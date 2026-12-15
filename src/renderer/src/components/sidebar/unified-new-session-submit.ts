import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  openUnifiedTeamChat,
  resolveQuickSessionPreferredSurface,
  resolveWorktreeIdForQuickChat,
  startQuickAgentSession
} from '../delivery/lib/orca-bridge'
import { patchTeamChatState, sendTeamChatMessage } from '../delivery/lib/team-chat-store'
import type { TeamAccessMode } from '../delivery/views/team-chat/team-chat-types'
import { setLeftSidebarWorkspaceTab, setWorkspaceMainSurface } from './t3-thread-state'
import type { PickableAgent } from './UnifiedNewSessionModeFields'
import type { UnifiedNewSessionMode } from './unified-new-session-state'
import { buildQuickSessionOptions, type QuickAgentModelOption } from './use-quick-agent-models'

export type UnifiedNewSessionSubmitParams = {
  mode: UnifiedNewSessionMode
  projectPath: string
  selectedProjectLabel: string
  singleAgent: PickableAgent
  selectedModel: string
  selectedEffort: string
  singleCatalogModels: readonly QuickAgentModelOption[]
  isolateWorktree: boolean
  raceAgents: readonly PickableAgent[]
  raceModelByAgent: Readonly<Partial<Record<PickableAgent, string>>>
  recipientId: string
  accessMode: TeamAccessMode
  prompt: string
}

export async function submitUnifiedNewSession(
  params: UnifiedNewSessionSubmitParams
): Promise<boolean> {
  const {
    mode,
    projectPath,
    selectedProjectLabel,
    singleAgent,
    selectedModel,
    selectedEffort,
    singleCatalogModels,
    isolateWorktree,
    raceAgents,
    raceModelByAgent,
    recipientId,
    accessMode,
    prompt
  } = params

  if (mode === 'chat') {
    const sessionOptions = buildQuickSessionOptions(
      selectedModel,
      selectedEffort,
      singleCatalogModels
    )
    return startQuickAgentSession({
      agent: singleAgent,
      projectPath: projectPath || undefined,
      projectName: selectedProjectLabel || undefined,
      prompt: prompt.trim() || undefined,
      sessionOptions,
      isolateWorktree: Boolean(projectPath && isolateWorktree)
    })
  }

  if (mode === 'team') {
    const text = prompt.trim()
    if (!text) {
      openUnifiedTeamChat({ createNew: true, workspacePath: projectPath })
      patchTeamChatState({
        recipientIds: recipientId && recipientId !== 'all' ? [recipientId] : [],
        accessMode
      })
      return true
    }
    const ok = await sendTeamChatMessage({
      text,
      workspacePath: projectPath,
      recipientId,
      accessMode,
      forceNewRoom: true
    })
    if (ok) {
      openUnifiedTeamChat()
    }
    return ok
  }

  const cleanPrompt = prompt.trim()
  if (!cleanPrompt || raceAgents.length === 0) {
    toast.error('请至少选择一个模型并输入对比指令')
    return false
  }
  const worktreeId = await resolveWorktreeIdForQuickChat(
    projectPath || undefined,
    selectedProjectLabel || undefined
  )
  if (!worktreeId) {
    toast.error('未找到可用工作区，请先选择一个本地项目')
    return false
  }
  const state = useAppStore.getState()
  setWorkspaceMainSurface('orca')
  setLeftSidebarWorkspaceTab('sessions', 'orca')
  state.setActiveView('terminal')
  activateAndRevealWorkspace(worktreeId, { navigationIntent: 'user-open' })
  let launchedCount = 0
  for (const [idx, agent] of raceAgents.entries()) {
    const preferredSurface = resolveQuickSessionPreferredSurface(agent, state.settings)
    const pickedModel = raceModelByAgent[agent]?.trim()
    const sessionOptions = pickedModel ? { model: pickedModel } : undefined
    const outcome = launchAgentInNewTabWithOutcome({
      requestId: createNonSecureContextUuid(),
      agent,
      ...(preferredSurface ? { preferredSurface } : {}),
      ...(sessionOptions ? { sessionOptions, chatSessionOptions: sessionOptions } : {}),
      prompt: cleanPrompt,
      worktreeId,
      activate: idx === 0
    })
    if (outcome && !('refused' in outcome)) {
      launchedCount += 1
    }
  }
  if (launchedCount === 0) {
    toast.error('未能启动对比模型标签页，请检查所选 Agent 是否可用')
    return false
  }
  toast.success(`已并行启动 ${launchedCount} 个模型标签页对比执行`, {
    id: 'race-launch',
    duration: 2000
  })
  return true
}
