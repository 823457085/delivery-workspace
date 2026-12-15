import { useAppStore } from '@/store/index'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { activateStructuredAgentSessionById } from '@/lib/agent-session/structured-agent-session-tab-activation'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateTabAndFocusPane } from '@/lib/workspace/tabs/activate-tab-and-focus-pane'
import { buildAiVaultResumeStartupForWorktree } from '@/lib/agent-session/resume/history/ai-vault-resume-command'
import { describeAiVaultResumeFailure } from '@/lib/agent-session/resume/history/ai-vault-resume-refusal'
import {
  dropDeletedRemoteResumeCwd,
  prepareAiVaultSessionForTerminalResume
} from '@/lib/agent-session/resume/history/ai-vault-session-resume-preparation'
import { launchAiVaultSessionAndReveal } from '@/lib/agent-session/resume/history/launch-ai-vault-session-and-reveal'
import {
  normalizeProjectFsPath,
  resolveDeliveryProjectForPath,
  type DeliveryProjectGroup
} from '../delivery/lib/delivery-project-catalog'
import { SCRATCH_WORKSPACE_DISPLAY_NAME } from '../delivery/lib/orca-bootstrap'
import { ensureOrcaRepoForPath } from '../delivery/lib/orca-bridge'
import {
  notifyAiVaultSessionPreparationFailure,
  resolveAiVaultSessionLaunchTargetOrNotify
} from '../right-sidebar/ai-vault/session-actions/ai-vault-session-launch-feedback'
import { resolveAiVaultSessionResumeInChatForWorkspace } from '../right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat-workspace'
import type { AiVaultResumeInChatEligibility } from '../right-sidebar/ai-vault/session-actions/ai-vault-session-resume-in-chat'
import { isIsolatedDeliveryCwd, setWorkspaceMainSurface } from './t3-thread-state'
import type { ActiveRunningPaneItem, ThreadLiveStatus } from './t3-thread-live-state'

export function focusLiveStructuredSession(liveStatus: ThreadLiveStatus | null): boolean {
  const sessionId = liveStatus ? chatPaneKeySessionId(liveStatus.paneKey) : null
  if (!sessionId || !liveStatus?.worktreeId) {
    return false
  }
  activateAndRevealWorkspace(liveStatus.worktreeId)
  return activateStructuredAgentSessionById({ worktreeId: liveStatus.worktreeId, sessionId })
}

export function focusRunningPaneItem(item: ActiveRunningPaneItem): void {
  setWorkspaceMainSurface('orca')
  const state = useAppStore.getState()
  state.setActiveView('terminal')
  if (item.worktreeId) {
    activateAndRevealWorkspace(item.worktreeId)
  }
  if (item.structuredSessionId && item.worktreeId) {
    activateStructuredAgentSessionById({
      worktreeId: item.worktreeId,
      sessionId: item.structuredSessionId
    })
    return
  }
  const parsed = parsePaneKey(item.paneKey)
  if (item.tabId && parsed && item.worktreeId) {
    state.setActiveTabType('terminal', item.worktreeId)
    activateTabAndFocusPane(item.tabId, parsed.leafId, { flashFocusedPane: true })
  }
}

function findScratchWorktreeId(): string | null {
  const state = useAppStore.getState()
  const scratchRepo =
    state.repos.find(
      (repo) => repo.kind === 'folder' && repo.displayName === SCRATCH_WORKSPACE_DISPLAY_NAME
    ) ?? state.repos.find((repo) => repo.kind === 'folder')
  return scratchRepo ? (state.worktreesByRepo[scratchRepo.id]?.[0]?.id ?? null) : null
}

export async function ensureRepoForOrphanedStructuredSession(
  workspaceId: string,
  catalogProjects: readonly DeliveryProjectGroup[]
): Promise<void> {
  const parsed = splitWorktreeIdForFilesystem(workspaceId)
  if (!parsed) {
    return
  }
  const state = useAppStore.getState()
  if (state.repos.some((repo) => repo.id === parsed.repoId)) {
    return
  }
  const normalizedTarget = normalizeProjectFsPath(parsed.worktreePath)
  if (
    !normalizedTarget ||
    state.repos.some((repo) => normalizeProjectFsPath(repo.path) === normalizedTarget)
  ) {
    return
  }
  const catalogMatch = resolveDeliveryProjectForPath(normalizedTarget, catalogProjects)
  await ensureOrcaRepoForPath(normalizedTarget, catalogMatch?.name, 'git', { silent: true })
}

export async function ensureWorktreeForUnregisteredSessionCwd(
  session: AiVaultSession,
  catalogProjects: readonly DeliveryProjectGroup[]
): Promise<string | null> {
  if (isIsolatedDeliveryCwd(session.cwd)) {
    return findScratchWorktreeId()
  }
  const cleanCwd = normalizeProjectFsPath(session.cwd)
  if (!cleanCwd) {
    return null
  }
  const catalogMatch = resolveDeliveryProjectForPath(cleanCwd, catalogProjects)
  const targetPath =
    catalogMatch &&
    (cleanCwd === catalogMatch.primaryPath || cleanCwd.startsWith(`${catalogMatch.primaryPath}/`))
      ? catalogMatch.primaryPath
      : cleanCwd
  const repoId = await ensureOrcaRepoForPath(targetPath, catalogMatch?.name, 'git', {
    silent: true
  })
  if (!repoId) {
    return null
  }
  const worktrees = useAppStore.getState().worktreesByRepo[repoId] ?? []
  const exact = worktrees.find(
    (wt) =>
      normalizeProjectFsPath(wt.path) === cleanCwd ||
      cleanCwd.startsWith(`${normalizeProjectFsPath(wt.path)}/`)
  )
  return exact?.id ?? worktrees[0]?.id ?? null
}

export function resolveFreshSessionResumeInChat(
  session: AiVaultSession,
  worktreeId: string
): AiVaultResumeInChatEligibility {
  const fresh = useAppStore.getState()
  return resolveAiVaultSessionResumeInChatForWorkspace({
    session,
    resumeState: { blocked: false, worktreeId, usesSessionWorktree: true },
    activeWorkspaceId: worktreeId,
    targetState: {
      folderWorkspaces: selectFolderWorkspaces(fresh),
      projectGroups: fresh.projectGroups,
      repos: fresh.repos,
      worktreesByRepo: selectWorktreesByRepo(fresh),
      activeRepoId: fresh.activeRepoId,
      activeWorktreeId: fresh.activeWorktreeId,
      projects: fresh.projects,
      settings: fresh.settings
    },
    settings: fresh.settings
  })
}

export function resumeCliSessionInTerminalFromFreshStore(
  session: AiVaultSession,
  targetWorktreeId?: string | null
): void {
  const fresh = useAppStore.getState()
  const target = resolveAiVaultSessionLaunchTargetOrNotify({
    sessionFilePath: session.filePath,
    sessionExecutionHostId: session.executionHostId,
    activeWorktreeId: fresh.activeWorktreeId ?? null,
    targetWorktreeId: targetWorktreeId ?? undefined,
    targetState: {
      folderWorkspaces: selectFolderWorkspaces(fresh),
      projectGroups: fresh.projectGroups,
      repos: fresh.repos,
      worktreesByRepo: selectWorktreesByRepo(fresh),
      activeRepoId: fresh.activeRepoId,
      activeWorktreeId: fresh.activeWorktreeId,
      projects: fresh.projects,
      settings: fresh.settings
    }
  })
  if (!target) {
    return
  }
  const describeFailure = (message: string): string =>
    describeAiVaultResumeFailure(new Error(message), session.agent)
  void prepareAiVaultSessionForTerminalResume(session)
    .then(dropDeletedRemoteResumeCwd)
    .then((preparedSession) =>
      buildAiVaultResumeStartupForWorktree({
        state: useAppStore.getState(),
        worktreeId: target.worktreeId,
        session: preparedSession,
        commandOverride: fresh.settings?.agentCmdOverrides?.[session.agent]
      })
    )
    .then((startup) =>
      launchAiVaultSessionAndReveal(
        { agent: session.agent, worktreeId: target.worktreeId, ...startup },
        describeFailure
      )
    )
    .catch((error: unknown) =>
      notifyAiVaultSessionPreparationFailure(error, session.agent, describeFailure)
    )
}
