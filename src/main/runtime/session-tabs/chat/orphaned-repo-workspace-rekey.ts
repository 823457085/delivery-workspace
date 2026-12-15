import type { AgentSessionExecutionLocation } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import { withTimeout } from '../../../../shared/concurrency/promise-timeout-fallback'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  composeWorktreeId,
  getRepoMainWorktreeId,
  isFolderWorkspaceInstanceId,
  splitWorktreeIdForFilesystem
} from '../../../../shared/worktree/id'
import { areWorktreePathsEqual } from '../../../git/worktrees/catalog/worktree-path-comparison'
import { worktreeRetentionPathComparisonKey } from '../../../workspaces/catalog/worktree-retention-path-comparison'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import type { RuntimeWorktreeScanResult } from '../../workspaces/catalog/repo-worktree-resolution-scan'
import { peekActiveAgentSessionRecordStore } from './migrated-folder-workspace-rekey'

function localWorkspacePathsMatch(
  leftPath: string,
  rightPath: string,
  wslDistro: string | null
): boolean {
  if (areWorktreePathsEqual(leftPath, rightPath)) {
    return true
  }
  return (
    !wslDistro &&
    process.platform === 'darwin' &&
    worktreeRetentionPathComparisonKey(leftPath, 'darwin') ===
      worktreeRetentionPathComparisonKey(rightPath, 'darwin')
  )
}

/**
 * Resolves a live local repo's workspaceId for a persisted chat record whose recorded repoId was
 * removed (for example after a legacy worktree repo cleanup or removing and re-adding a project
 * across restarts). Only matches when no host still registers the old repoId and exactly one live
 * local repo owns the recorded path.
 */
export function resolveOrphanedLocalRepoWorkspaceTarget(
  repos: readonly Repo[],
  location: Pick<AgentSessionExecutionLocation, 'executionHostId' | 'workspaceId' | 'wslDistro'>
): string | null {
  if (location.executionHostId !== LOCAL_EXECUTION_HOST_ID) {
    return null
  }
  const parsed = splitWorktreeIdForFilesystem(location.workspaceId)
  if (!parsed) {
    return null
  }
  if (repos.some((row) => row.id === parsed.repoId)) {
    return null
  }
  const matched = repos.filter(
    (row) =>
      getRepoExecutionHostId(row) === LOCAL_EXECUTION_HOST_ID &&
      localWorkspacePathsMatch(row.path, parsed.worktreePath, location.wslDistro)
  )
  if (matched.length !== 1) {
    return null
  }
  const target = getRepoMainWorktreeId(matched[0])
  return target !== location.workspaceId ? target : null
}

/**
 * Fallback for orphaned git-worktree chats whose recorded path is a linked worktree of a currently
 * registered local git repo rather than its main checkout root.
 */
export async function resolveOrphanedLocalGitWorktreeTarget(
  repos: readonly Repo[],
  location: Pick<AgentSessionExecutionLocation, 'executionHostId' | 'workspaceId' | 'wslDistro'>,
  scanRepo: (repo: Repo) => Promise<RuntimeWorktreeScanResult>
): Promise<string | null> {
  if (
    location.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
    isFolderWorkspaceInstanceId(location.workspaceId)
  ) {
    return null
  }
  const parsed = splitWorktreeIdForFilesystem(location.workspaceId)
  if (!parsed || repos.some((row) => row.id === parsed.repoId)) {
    return null
  }
  const localGitRepos = repos.filter(
    (row) => getRepoExecutionHostId(row) === LOCAL_EXECUTION_HOST_ID && !isFolderRepo(row)
  )
  const matches: string[] = []
  for (const repo of localGitRepos) {
    const scan = await withTimeout(scanRepo(repo), 5_000, { ok: false, worktrees: [] }).catch(
      () => ({ ok: false, worktrees: [] })
    )
    if (!scan.ok) {
      continue
    }
    const worktree = scan.worktrees.find((row) =>
      localWorkspacePathsMatch(row.path, parsed.worktreePath, location.wslDistro)
    )
    if (worktree) {
      matches.push(composeWorktreeId(repo.id, worktree.path))
      if (matches.length > 1) {
        return null
      }
    }
  }
  if (matches.length !== 1) {
    return null
  }
  return matches[0] !== location.workspaceId ? matches[0] : null
}

export function collectOrphanedLocalRepoWorktreePairs(
  repos: readonly Repo[],
  records: Iterable<{ location: AgentSessionExecutionLocation }>
): [string, string][] {
  const seen = new Set<string>()
  const pairs: [string, string][] = []
  for (const { location } of records) {
    if (seen.has(location.workspaceId)) {
      continue
    }
    seen.add(location.workspaceId)
    const target = resolveOrphanedLocalRepoWorkspaceTarget(repos, location)
    if (target) {
      pairs.push([location.workspaceId, target])
    }
  }
  return pairs
}

export async function reconcileOrphanedLocalRepoSessionsAtStartup(
  store: Pick<RuntimeStore, 'getRepos'>,
  rekey: (pairs: readonly (readonly [string, string])[]) => Promise<unknown>
): Promise<void> {
  const recordStore = peekActiveAgentSessionRecordStore()
  if (!recordStore || recordStore.readOnly) {
    return
  }
  const pairs = collectOrphanedLocalRepoWorktreePairs(store.getRepos(), recordStore.listRecords())
  if (pairs.length === 0) {
    return
  }
  try {
    await rekey(pairs)
  } catch (error) {
    const logger = getStructuredAgentSessionHost()?.deps.logger
    if (logger) {
      logger.warn('reconciling orphaned local repo workspace chats failed', {
        scope: 'startup-workspace-rekey',
        error
      })
    } else {
      console.warn('[agent-session] reconciling orphaned local repo workspace chats failed', error)
    }
  }
}
