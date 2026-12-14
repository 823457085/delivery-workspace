import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { setAiVaultSidebarPreferredScope } from '@/components/right-sidebar/ai-vault/scope/ai-vault-panel-transient-state'
import { setLeftSidebarWorkspaceTab } from '@/components/sidebar/t3-thread-state'
import {
  deliveryGet,
  getDeliveryStatus,
  openDeliveryExternalUrl,
  openDeliveryLocalPath
} from './delivery-client'

const BOOTSTRAP_STORAGE_KEY = 'orca-delivery:workspaces-bootstrapped:v1'
let bootstrapInflight: Promise<void> | null = null

function normalizeFsPath(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

export async function ensureOrcaRepoForPath(
  repoPath: string,
  displayName?: string
): Promise<string | null> {
  const normalized = normalizeFsPath(repoPath)
  if (!normalized) {
    return null
  }
  const state = useAppStore.getState()
  const existing = state.repos.find((repo) => normalizeFsPath(repo.path) === normalized)
  if (existing) {
    return existing.id
  }
  const added = await state.addRepoPath(normalized)
  if (added) {
    return added.id
  }
  if (!window.api?.repos?.add) {
    return null
  }
  const result = await window.api.repos.add({
    path: normalized,
    displayName: displayName || undefined
  })
  if ('error' in result) {
    toast.error(`无法添加到工作区仓库：${result.error}`)
    return null
  }
  await useAppStore.getState().fetchReposForAllHosts()
  return result.repo.id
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
  if (worktrees.length > 0) {
    state.setActiveView('terminal')
    activateAndRevealWorkspace(worktrees[0].id, { navigationIntent: 'user-open' })
    toast.success(`已切换到工作区：${displayName || worktrees[0].displayName}`)
    return
  }
  await launchOrcaAgentTask({
    name: displayName || repoPath.split('/').pop() || 'workspace',
    prompt: '',
    repoPath,
    displayName
  })
}

export async function launchOrcaAgentTask(options: {
  name: string
  prompt: string
  note?: string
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
  const defaultAgent = rawAgent && rawAgent !== 'blank' ? rawAgent : 'claude'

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

export async function bootstrapOrcaWorkspacesFromDelivery(force = false): Promise<void> {
  if (bootstrapInflight) {
    return bootstrapInflight
  }
  const state = useAppStore.getState()
  const gitRepos = state.repos.filter((repo) => repo.kind !== 'folder')
  if (!force && gitRepos.length > 0) {
    return
  }
  if (
    !force &&
    typeof localStorage !== 'undefined' &&
    localStorage.getItem(BOOTSTRAP_STORAGE_KEY)
  ) {
    return
  }
  if (!window.api?.repos?.add) {
    return
  }

  bootstrapInflight = (async () => {
    try {
      const [status, projRes, rtRes] = await Promise.all([
        getDeliveryStatus(false).catch(() => null),
        deliveryGet<{ projects?: { name?: string; path?: string; clean?: boolean }[] }>(
          '/api/source/projects'
        ).catch(() => ({ projects: [] })),
        deliveryGet<{ runs?: { workspacePath?: string }[] }>('/api/agent-runtimes?status=0').catch(
          () => ({ runs: [] })
        )
      ])

      const workspaceDir = normalizeFsPath(status?.workspaceDir || '')
      if (workspaceDir) {
        await window.api.repos
          .add({ path: workspaceDir, kind: 'folder', displayName: 'Delivery 历史会话工作区' })
          .catch(() => null)
      }

      const projects = projRes.projects ?? []
      const recentPaths = (rtRes.runs ?? [])
        .map((r) => normalizeFsPath(r.workspacePath || ''))
        .filter((p) => p && !p.includes('/.local/data/') && !p.includes('/var/folders/'))

      const matchedProjects: { path: string; name?: string }[] = []
      const seenPaths = new Set<string>(workspaceDir ? [workspaceDir] : [])
      for (const recent of recentPaths) {
        const hit = projects.find((proj) => {
          const pp = normalizeFsPath(proj.path || '')
          return pp && (recent === pp || recent.startsWith(`${pp}/`))
        })
        const hitPath = normalizeFsPath(hit?.path || '')
        if (hit && hitPath && !seenPaths.has(hitPath)) {
          seenPaths.add(hitPath)
          matchedProjects.push({ path: hitPath, name: hit.name })
        }
        if (matchedProjects.length >= 4) {
          break
        }
      }

      if (matchedProjects.length < 3) {
        for (const proj of projects) {
          const pp = normalizeFsPath(proj.path || '')
          if (!pp || seenPaths.has(pp)) {
            continue
          }
          if (proj.clean === false || matchedProjects.length < 2) {
            seenPaths.add(pp)
            matchedProjects.push({ path: pp, name: proj.name })
          }
          if (matchedProjects.length >= 4) {
            break
          }
        }
      }

      for (const item of matchedProjects) {
        await window.api.repos
          .add({ path: item.path, kind: 'git', displayName: item.name || undefined })
          .catch(() => null)
      }

      await useAppStore.getState().fetchReposForAllHosts()
      await useAppStore.getState().fetchAllWorktrees()

      const fresh = useAppStore.getState()
      const allWorktrees = Object.values(fresh.worktreesByRepo).flat()
      const deliveryRepo = workspaceDir
        ? fresh.repos.find((r) => normalizeFsPath(r.path) === workspaceDir)
        : undefined
      const preferredWorktree =
        (deliveryRepo ? fresh.worktreesByRepo[deliveryRepo.id]?.[0] : undefined) ?? allWorktrees[0]
      if (!fresh.activeWorktreeId && preferredWorktree) {
        fresh.setActiveWorktree(preferredWorktree.id, undefined, { skipActivationSpawn: true })
      }
      setAiVaultSidebarPreferredScope('all')
      setLeftSidebarWorkspaceTab('sessions')
      if (fresh.rightSidebarTab === 'vault') {
        fresh.setRightSidebarTab('explorer')
      }
      fresh.setRightSidebarOpen(false)

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BOOTSTRAP_STORAGE_KEY, '1')
      }
    } finally {
      bootstrapInflight = null
    }
  })()

  return bootstrapInflight
}

export async function launchScratchOrcaChat(): Promise<void> {
  await bootstrapOrcaWorkspacesFromDelivery()
  const state = useAppStore.getState()
  const allWorktrees = Object.values(state.worktreesByRepo).flat()
  const targetWorktreeId = state.activeWorktreeId ?? allWorktrees[0]?.id ?? null
  if (!targetWorktreeId) {
    state.setActiveView('terminal')
    state.openModal('new-workspace-composer', { telemetrySource: 'sidebar' })
    return
  }
  const rawAgent = state.settings?.defaultTuiAgent
  const agent = rawAgent && rawAgent !== 'blank' ? rawAgent : 'claude'
  state.setActiveView('terminal')
  activateAndRevealWorkspace(targetWorktreeId, { navigationIntent: 'user-open' })
  launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    agent,
    worktreeId: targetWorktreeId,
    activate: true
  })
}

export async function openOrcaNativeSessions(): Promise<void> {
  await bootstrapOrcaWorkspacesFromDelivery()
  setAiVaultSidebarPreferredScope('all')
  setLeftSidebarWorkspaceTab('sessions')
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

export function returnToOrcaWorkspaces(): void {
  void openOrcaNativeSessions()
}

export function openOrcaNativeTasks(): void {
  useAppStore.getState().openTaskPage()
}

export function openOrcaNativeAutomations(): void {
  useAppStore.getState().openAutomationsPage()
}

export function openOrcaNativeSkills(): void {
  useAppStore.getState().openSkillsPage()
}

export async function copyToClipboard(text: string, label = '已复制到剪贴板'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(label)
  } catch {
    toast.error('复制失败')
  }
}

export { openDeliveryExternalUrl, openDeliveryLocalPath }
