import { useAppStore } from '@/store/index'
import {
  folderBasename,
  normalizeProjectFsPath
} from '@/components/delivery/lib/delivery-project-catalog'
import { ensureOrcaRepoForPath } from '@/components/delivery/lib/orca-bridge'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { isWorktreeRetiredByRemoval } from '../../../../../shared/worktree/removal/removal-visibility'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { SourceControlScope } from '../source-control/panel/worktree-scope'

export type ResolvedRightSidebarScope = {
  worktree: Worktree
  repo: Repo
  resolvedPath: string
  owner: SourceControlScope
}

function makeResolvedScope(
  worktree: Worktree,
  repo: Repo,
  resolvedPath: string,
  placementWorkspaceId: string,
  embedded: boolean
): ResolvedRightSidebarScope {
  return {
    worktree,
    repo,
    resolvedPath,
    owner: {
      worktreeId: worktree.id,
      repoId: repo.id,
      executionHostId: worktree.hostId ?? getRepoExecutionHostId(repo) ?? LOCAL_EXECUTION_HOST_ID,
      worktree,
      repo,
      attachedAt: worktree.createdAt ?? 0,
      placementWorkspaceId,
      embedded
    }
  }
}

export function findExistingWorktreeScopeForPath(
  targetPath: string,
  placementWorkspaceId: string,
  embedded = false
): ResolvedRightSidebarScope | null {
  const normalized = normalizeProjectFsPath(targetPath)
  if (!normalized) {
    return null
  }
  const state = useAppStore.getState()
  const repoById = new Map(state.repos.map((repo) => [repo.id, repo]))
  for (const worktrees of Object.values(state.worktreesByRepo)) {
    for (const worktree of worktrees) {
      if (isWorktreeRetiredByRemoval(worktree)) {
        continue
      }
      const repo = repoById.get(worktree.repoId)
      if (!repo || repo.connectionId) {
        continue
      }
      const wtPath = normalizeProjectFsPath(worktree.taskFolderRoot ?? worktree.path)
      if (wtPath === normalized) {
        return makeResolvedScope(worktree, repo, wtPath, placementWorkspaceId, embedded)
      }
    }
  }
  return null
}

const inflightRegistrations = new Map<string, Promise<ResolvedRightSidebarScope | null>>()

export async function ensureRightSidebarScopeForPath(
  targetPath: string,
  displayName: string | undefined,
  placementWorkspaceId: string,
  embedded = false
): Promise<ResolvedRightSidebarScope | null> {
  const normalized = normalizeProjectFsPath(targetPath)
  if (!normalized) {
    return null
  }
  const existing = findExistingWorktreeScopeForPath(normalized, placementWorkspaceId, embedded)
  if (existing) {
    return existing
  }
  const inflightKey = `${normalized}::${placementWorkspaceId}::${embedded ? '1' : '0'}`
  const pending = inflightRegistrations.get(inflightKey)
  if (pending) {
    return pending
  }
  const task = (async (): Promise<ResolvedRightSidebarScope | null> => {
    const repoId = await ensureOrcaRepoForPath(
      normalized,
      displayName || folderBasename(normalized) || undefined,
      'git',
      { silent: true }
    )
    if (!repoId) {
      return null
    }
    let found = findExistingWorktreeScopeForPath(normalized, placementWorkspaceId, embedded)
    if (found) {
      return found
    }
    await useAppStore.getState().fetchAllWorktrees()
    found = findExistingWorktreeScopeForPath(normalized, placementWorkspaceId, embedded)
    if (found) {
      return found
    }
    const fresh = useAppStore.getState()
    const repo = fresh.repos.find((item) => item.id === repoId)
    const fallbackWorktree = (fresh.worktreesByRepo[repoId] ?? []).find(
      (item) => !isWorktreeRetiredByRemoval(item)
    )
    if (!repo || !fallbackWorktree) {
      return null
    }
    const resolvedPath = normalizeProjectFsPath(
      fallbackWorktree.taskFolderRoot ?? fallbackWorktree.path
    )
    return makeResolvedScope(fallbackWorktree, repo, resolvedPath, placementWorkspaceId, embedded)
  })()
  inflightRegistrations.set(inflightKey, task)
  try {
    return await task
  } finally {
    inflightRegistrations.delete(inflightKey)
  }
}
