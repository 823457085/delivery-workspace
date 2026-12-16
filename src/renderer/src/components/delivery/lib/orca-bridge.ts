import { toast } from 'sonner'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { openDeliveryExternalUrl, openDeliveryLocalPath } from './delivery-client'
import { getMobileDeliveryNavigator, isDeliveryMobileWebClient } from './mobile-delivery-runtime'
import { refreshTeamDashboard, selectTeamRoom, startNewTeamRoom } from './team-chat-store'

async function loadDesktopBridge() {
  return import('./orca-bridge-desktop')
}

export async function bootstrapOrcaWorkspacesFromDelivery(force = false): Promise<void> {
  if (isDeliveryMobileWebClient()) {
    toast.info('工作区同步仅在电脑端桌面可用')
    return
  }
  const desktop = await loadDesktopBridge()
  await desktop.bootstrapOrcaWorkspacesFromDelivery(force)
}

export async function ensureOrcaRepoForPath(
  repoPath: string,
  displayName?: string,
  kind: 'git' | 'folder' = 'git',
  options?: { silent?: boolean }
): Promise<string | null> {
  if (isDeliveryMobileWebClient()) {
    return null
  }
  const desktop = await loadDesktopBridge()
  return desktop.ensureOrcaRepoForPathDesktop(repoPath, displayName, kind, options)
}

export async function openProjectInOrcaWorkspace(
  repoPath: string,
  displayName?: string
): Promise<void> {
  if (isDeliveryMobileWebClient()) {
    toast.info(`「${displayName || repoPath}」的本地代码工作区需在电脑端打开`)
    return
  }
  const desktop = await loadDesktopBridge()
  await desktop.openProjectInOrcaWorkspaceDesktop(repoPath, displayName)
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
  if (isDeliveryMobileWebClient()) {
    if (options.prompt.trim()) {
      await copyToClipboard(
        options.prompt.trim(),
        '已复制任务提示词，可在群聊中直接派发或在电脑端执行'
      )
    } else {
      toast.info('本地 Worktree Agent 会话需在电脑端发起')
    }
    return
  }
  const desktop = await loadDesktopBridge()
  await desktop.launchOrcaAgentTaskDesktop(options)
}

export async function resolveWorktreeIdForQuickChat(
  projectPath?: string,
  projectName?: string
): Promise<string | null> {
  if (isDeliveryMobileWebClient()) {
    return null
  }
  const desktop = await loadDesktopBridge()
  return desktop.resolveWorktreeIdForQuickChatDesktop(projectPath, projectName)
}

export function resolveQuickSessionPreferredSurface(
  agent: Exclude<TuiAgent, 'blank'>,
  settings?: Pick<GlobalSettings, 'agentDefaultSurface' | 'nativeChatProviders'> | null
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
  if (isDeliveryMobileWebClient()) {
    toast.info('本地 Agent 终端会话需在电脑端桌面发起')
    return false
  }
  const desktop = await loadDesktopBridge()
  return desktop.startQuickAgentSessionDesktop(options)
}

export async function launchScratchOrcaChat(): Promise<void> {
  await startQuickAgentSession({})
}

export async function openOrcaNativeSessions(): Promise<void> {
  if (isDeliveryMobileWebClient()) {
    toast.info('本地 Agent 会话列表需在电脑端桌面查看')
    return
  }
  const desktop = await loadDesktopBridge()
  await desktop.openOrcaNativeSessionsDesktop()
}

export function openUnifiedTeamChat(options?: {
  roomId?: string
  createNew?: boolean
  workspacePath?: string
}): void {
  if (isDeliveryMobileWebClient()) {
    const mobileNav = getMobileDeliveryNavigator()
    if (mobileNav) {
      mobileNav.openTeamChat(options)
    } else {
      if (options?.createNew) {
        startNewTeamRoom(options.workspacePath)
      } else if (options?.roomId) {
        selectTeamRoom(options.roomId)
      }
      void refreshTeamDashboard(true)
    }
    return
  }
  void loadDesktopBridge().then((desktop) => desktop.openUnifiedTeamChatDesktop(options))
}

export function returnToOrcaWorkspaces(): void {
  void openOrcaNativeSessions()
}

export function openOrcaNativeSkills(): void {
  if (isDeliveryMobileWebClient()) {
    toast.info('本地 Skills 管理需在电脑端桌面打开')
    return
  }
  void loadDesktopBridge().then((desktop) => desktop.openOrcaNativeSkillsDesktop())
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
