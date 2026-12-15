import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { setAiVaultSidebarPreferredScope } from '@/components/right-sidebar/ai-vault/scope/ai-vault-panel-transient-state'
import {
  setLeftSidebarWorkspaceTab,
  setWorkspaceMainSurface
} from '@/components/sidebar/t3-thread-state'
import {
  getDeliveryStatus,
  openDeliveryExternalUrl,
  openDeliveryLocalPath
} from './delivery-client'
import { folderBasename, normalizeProjectFsPath } from './delivery-project-catalog'
import {
  bootstrapOrcaWorkspacesFromDelivery,
  SCRATCH_WORKSPACE_DISPLAY_NAME
} from './orca-bootstrap'
import { refreshTeamDashboard, selectTeamRoom, startNewTeamRoom } from './team-chat-store'

export { bootstrapOrcaWorkspacesFromDelivery } from './orca-bootstrap'

export async function ensureOrcaRepoForPath(
  repoPath: string,
  displayName?: string,
  kind: 'git' | 'folder' = 'git',
  options?: { silent?: boolean }
): Promise<string | null> {
  const normalized = normalizeProjectFsPath(repoPath)
  if (!normalized) {
    return null
  }
  const state = useAppStore.getState()
  const existing = state.repos.find((repo) => normalizeProjectFsPath(repo.path) === normalized)
  if (existing) {
    return existing.id
  }
  if (window.api?.repos?.add) {
    const first = await window.api.repos.add({
      path: normalized,
      kind,
      displayName: displayName || undefined
    })
    const result =
      'error' in first && kind === 'git'
        ? await window.api.repos.add({
            path: normalized,
            kind: 'folder',
            displayName: displayName || undefined
          })
        : first
    if (!('error' in result)) {
      await useAppStore.getState().fetchReposForAllHosts()
      await useAppStore.getState().fetchAllWorktrees()
      return result.repo.id
    }
    if (!options?.silent) {
      toast.error(`无法添加到工作区：${result.error}`)
    }
    return null
  }
  const added = await state.addRepoPath(normalized, kind)
  return added?.id ?? null
}

export async function openProjectInOrcaWorkspace(
  repoPath: string,
  displayName?: string
): Promise<void> {
  const repoId = await ensureOrcaRepoForPath(repoPath, displayName)
  if (!repoId) {
    return
  }
  const state = useAppStore.getState()
  const worktrees = state.worktreesByRepo[repoId] ?? []
  setWorkspaceMainSurface('orca')
  state.setActiveView('terminal')
  if (worktrees.length > 0) {
    activateAndRevealWorkspace(worktrees[0].id, { navigationIntent: 'user-open' })
    return
  }
  await launchOrcaAgentTask({
    name: displayName || folderBasename(repoPath) || 'workspace',
    prompt: '',
    repoPath,
    displayName
  })
}

export async function launchOrcaAgentTask(options: {
  name: string
  prompt: string
  note?: string
  agent?: Exclude<TuiAgent, 'blank'>
  repoPath?: string
  displayName?: string
  baseBranch?: string
  jiraKey?: string
  jiraTitle?: string
  jiraUrl?: string
}): Promise<void> {
  const repoId = options.repoPath
    ? await ensureOrcaRepoForPath(options.repoPath, options.displayName)
    : null
  const state = useAppStore.getState()
  const rawAgent = state.settings?.defaultTuiAgent
  const defaultAgent = options.agent ?? (rawAgent && rawAgent !== 'blank' ? rawAgent : 'claude')

  setWorkspaceMainSurface('orca')
  state.setNewWorkspaceDraft({
    repoId,
    name: options.name.slice(0, 64),
    prompt: options.prompt,
    note: options.note ?? '',
    attachments: [],
    linkedWorkItem: options.jiraKey
      ? {
          provider: 'jira',
          type: 'issue',
          number: 0,
          title: options.jiraTitle || options.jiraKey,
          url: options.jiraUrl || '',
          jiraIdentifier: options.jiraKey,
          ...(repoId ? { repoId } : {})
        }
      : null,
    agent: defaultAgent,
    linkedIssue: options.jiraKey ?? '',
    linkedPR: null,
    ...(options.baseBranch ? { baseBranch: options.baseBranch } : {})
  })
  state.setActiveView('terminal')
  state.openModal('new-workspace-composer')
}

export async function resolveWorktreeIdForQuickChat(
  projectPath?: string,
  projectName?: string
): Promise<string | null> {
  await bootstrapOrcaWorkspacesFromDelivery()
  const cleanPath = normalizeProjectFsPath(projectPath)
  if (cleanPath) {
    const repoId = await ensureOrcaRepoForPath(cleanPath, projectName, 'git')
    if (!repoId) {
      return null
    }
    const worktrees = useAppStore.getState().worktreesByRepo[repoId] ?? []
    const matched = worktrees.find((wt) => normalizeProjectFsPath(wt.path) === cleanPath)
    return matched?.id ?? worktrees[0]?.id ?? null
  }
  const status = await getDeliveryStatus(false).catch(() => null)
  const scratchDir = normalizeProjectFsPath(status?.workspaceDir || '')
  if (scratchDir) {
    const scratchRepoId = await ensureOrcaRepoForPath(
      scratchDir,
      SCRATCH_WORKSPACE_DISPLAY_NAME,
      'folder',
      { silent: true }
    )
    if (scratchRepoId) {
      const wt = useAppStore.getState().worktreesByRepo[scratchRepoId]?.[0]?.id
      if (wt) {
        return wt
      }
    }
  }
  const fresh = useAppStore.getState()
  const folderRepo =
    fresh.repos.find(
      (r) => r.kind === 'folder' && r.displayName === SCRATCH_WORKSPACE_DISPLAY_NAME
    ) ?? fresh.repos.find((r) => r.kind === 'folder')
  if (folderRepo && fresh.worktreesByRepo[folderRepo.id]?.[0]?.id) {
    return fresh.worktreesByRepo[folderRepo.id][0].id
  }
  return fresh.activeWorktreeId ?? Object.values(fresh.worktreesByRepo).flat()[0]?.id ?? null
}

export function resolveQuickSessionPreferredSurface(
  agent: Exclude<TuiAgent, 'blank'>,
  settings:
    | Pick<GlobalSettings, 'agentDefaultSurface' | 'nativeChatProviders'>
    | null
    | undefined = useAppStore.getState().settings
): 'chat' | undefined {
  if (settings?.agentDefaultSurface === 'terminal') {
    return undefined
  }
  if (settings?.nativeChatProviders?.[agent] === false) {
    return undefined
  }
  return 'chat'
}

export async function startQuickAgentSession(options: {
  agent?: Exclude<TuiAgent, 'blank'>
  projectPath?: string
  projectName?: string
  prompt?: string
  sessionOptions?: Readonly<Record<string, string>>
  isolateWorktree?: boolean
}): Promise<boolean> {
  if (options.isolateWorktree && options.projectPath) {
    await launchOrcaAgentTask({
      name: options.projectName || folderBasename(options.projectPath) || 'task',
      prompt: options.prompt ?? '',
      agent: options.agent,
      repoPath: options.projectPath,
      displayName: options.projectName
    })
    return true
  }
  const targetWorktreeId = await resolveWorktreeIdForQuickChat(
    options.projectPath,
    options.projectName
  )
  const state = useAppStore.getState()
  setWorkspaceMainSurface('orca')
  setLeftSidebarWorkspaceTab('sessions', 'orca')
  state.setActiveView('terminal')
  if (!targetWorktreeId) {
    state.openModal('new-workspace-composer', { telemetrySource: 'sidebar' })
    return false
  }
  const rawDefault = state.settings?.defaultTuiAgent
  const agent: Exclude<TuiAgent, 'blank'> =
    options.agent ?? (rawDefault && rawDefault !== 'blank' ? rawDefault : 'claude')
  const preferredSurface = resolveQuickSessionPreferredSurface(agent, state.settings)
  const hasSessionOptions = Boolean(
    options.sessionOptions && Object.keys(options.sessionOptions).length > 0
  )
  activateAndRevealWorkspace(targetWorktreeId, { navigationIntent: 'user-open' })
  launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    agent,
    worktreeId: targetWorktreeId,
    ...(preferredSurface ? { preferredSurface } : {}),
    ...(hasSessionOptions
      ? {
          sessionOptions: options.sessionOptions,
          chatSessionOptions: options.sessionOptions
        }
      : {}),
    ...(options.prompt?.trim() ? { prompt: options.prompt.trim() } : {}),
    activate: true
  })
  return true
}

export async function launchScratchOrcaChat(): Promise<void> {
  await startQuickAgentSession({})
}

export async function openOrcaNativeSessions(): Promise<void> {
  await bootstrapOrcaWorkspacesFromDelivery()
  setAiVaultSidebarPreferredScope('all')
  setLeftSidebarWorkspaceTab('sessions', 'orca')
  const state = useAppStore.getState()
  if (state.rightSidebarTab === 'vault') {
    state.setRightSidebarTab('explorer')
  }
  state.setRightSidebarOpen(false)
  if (state.sidebarWidth < 310) {
    state.setSidebarWidth(320)
  }
  if (!state.sidebarOpen) {
    state.setSidebarOpen(true)
  }
  state.setActiveView('terminal')
}

export function openUnifiedTeamChat(options?: {
  roomId?: string
  createNew?: boolean
  workspacePath?: string
}): void {
  const state = useAppStore.getState()
  if (state.sidebarWidth < 310) {
    state.setSidebarWidth(320)
  }
  if (!state.sidebarOpen) {
    state.setSidebarOpen(true)
  }
  setLeftSidebarWorkspaceTab('team', 'team')
  state.setActiveView('terminal')
  if (options?.createNew) {
    startNewTeamRoom(options.workspacePath)
  } else if (options?.roomId) {
    selectTeamRoom(options.roomId)
  }
  void refreshTeamDashboard(true)
}

export function returnToOrcaWorkspaces(): void {
  void openOrcaNativeSessions()
}

export function openOrcaNativeSkills(): void {
  useAppStore.getState().openSkillsPage()
}

export async function copyToClipboard(text: string, label = '已复制到剪贴板'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(label, { id: 'clipboard-copied', duration: 1500 })
  } catch {
    toast.error('复制失败', { id: 'clipboard-copy-failed', duration: 2500 })
  }
}

export { openDeliveryExternalUrl, openDeliveryLocalPath }
