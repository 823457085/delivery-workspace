import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { deliveryMutate } from './delivery-client'
import {
  getTeamChatState,
  loadTeamRoomDetail,
  patchTeamChatState,
  refreshTeamDashboard
} from './team-chat-store'
import type {
  TeamAccessMode,
  TeamConfig,
  TeamMember,
  TeamPlanDecisionAction,
  TeamRoomDetail,
  TeamRoomSummary,
  TeamTaskDecisionAction
} from '../views/team-chat/team-chat-types'

function resolveMentionedMemberIds(text: string, members: readonly TeamMember[]): string[] {
  const found: string[] = []
  for (const member of members) {
    if (!member.enabled) {
      continue
    }
    const byName = `@${member.name}`
    const byId = `@${member.id}`
    if (
      text.includes(byName) ||
      new RegExp(`(^|\\s)${byId}(?=\\s|$|[，。！？,:：])`, 'i').test(text)
    ) {
      found.push(member.id)
    }
  }
  return found
}

export async function sendTeamChatMessage(override?: {
  text?: string
  workspacePath?: string
  recipientId?: string
  memberIds?: string[]
  accessMode?: TeamAccessMode
  forceNewRoom?: boolean
}): Promise<boolean> {
  const state = getTeamChatState()
  const text = (override?.text ?? state.composerText).trim()
  if (!text || state.sending) {
    return false
  }
  const activeAccess = override?.accessMode ?? state.accessMode
  const enabledMembers = (state.config?.members ?? []).filter((m) => m.enabled)
  const enabledIdSet = new Set(enabledMembers.map((m) => m.id))

  let targetMemberIds: string[] = []
  if (override?.memberIds) {
    targetMemberIds = override.memberIds.filter((id) => enabledIdSet.has(id))
  } else if (override?.recipientId !== undefined) {
    targetMemberIds =
      override.recipientId &&
      override.recipientId !== 'all' &&
      enabledIdSet.has(override.recipientId)
        ? [override.recipientId]
        : []
  } else {
    const validSelected = state.recipientIds.filter((id) => enabledIdSet.has(id))
    const mentioned = resolveMentionedMemberIds(text, enabledMembers)
    targetMemberIds = [...new Set([...validSelected, ...mentioned])]
  }

  const forceNew = override?.forceNewRoom === true || state.creatingNew
  const workspacePath = (override?.workspacePath ?? state.newWorkspacePath).trim()

  patchTeamChatState({ sending: true })
  try {
    if (!override?.forceNewRoom && state.questionTarget) {
      const target = state.questionTarget
      await deliveryMutate(
        `/api/agent-runtimes/team-tasks/${encodeURIComponent(target.taskId)}/messages`,
        {
          body: {
            correlationId: target.questionId,
            text,
            accessMode: activeAccess,
            requestId: createNonSecureContextUuid()
          }
        }
      )
      patchTeamChatState({
        ...(override?.text === undefined ? { composerText: '' } : {}),
        questionTarget: null
      })
      toast.success('已回复团队问题，协作继续推进')
      if (state.selectedRoomId) {
        await loadTeamRoomDetail(state.selectedRoomId)
      }
      await refreshTeamDashboard(true)
      return true
    }

    const payload: Record<string, unknown> = {
      text,
      accessMode: activeAccess,
      requestId: createNonSecureContextUuid(),
      ...(state.config?.revision ? { expectedConfigRevision: state.config.revision } : {}),
      ...(targetMemberIds.length > 0 ? { memberIds: targetMemberIds } : {})
    }
    if (!forceNew && state.selectedRoomId) {
      payload.roomId = state.selectedRoomId
    } else if (workspacePath) {
      payload.workspacePath = workspacePath
    }
    const res = await deliveryMutate<TeamRoomDetail>('/api/agent-runtimes/group-chat/messages', {
      body: payload
    })
    patchTeamChatState({
      ...(override?.text === undefined ? { composerText: '', recipientIds: [] } : {}),
      ...(res?.room?.id
        ? { creatingNew: false, selectedRoomId: res.room.id, detail: res, questionTarget: null }
        : {})
    })
    toast.success(
      targetMemberIds.length > 0
        ? `已派发给 ${targetMemberIds.length} 位指定成员`
        : '已发送给协作团队'
    )
    await refreshTeamDashboard(true)
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '发送失败')
    return false
  } finally {
    patchTeamChatState({ sending: false })
  }
}

export async function submitTeamPlanAction(
  taskId: string,
  planRevision: number,
  action: TeamPlanDecisionAction,
  answers?: { questionId: string; text: string }[]
): Promise<void> {
  const state = getTeamChatState()
  if (!taskId || state.submittingAction) {
    return
  }
  patchTeamChatState({ submittingAction: true })
  try {
    await deliveryMutate(`/api/agent-runtimes/team-tasks/${encodeURIComponent(taskId)}/plan`, {
      body: {
        expectedRevision: planRevision,
        action,
        requestId: createNonSecureContextUuid(),
        ...(answers?.length ? { answers } : {})
      }
    })
    toast.success(
      action === 'confirm'
        ? '计划已确认，团队开始按计划执行'
        : action === 'replan'
          ? '已退回负责人重新制定计划'
          : '已取消本轮计划'
    )
    if (state.selectedRoomId) {
      await loadTeamRoomDetail(state.selectedRoomId)
    }
    await refreshTeamDashboard(true)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '计划操作失败')
  } finally {
    patchTeamChatState({ submittingAction: false })
  }
}

export async function submitTeamTaskDecision(
  taskId: string,
  action: TeamTaskDecisionAction,
  nodeId?: string
): Promise<void> {
  const state = getTeamChatState()
  if (!taskId || state.submittingAction) {
    return
  }
  patchTeamChatState({ submittingAction: true })
  try {
    await deliveryMutate(`/api/agent-runtimes/team-tasks/${encodeURIComponent(taskId)}/decision`, {
      body: {
        action,
        requestId: createNonSecureContextUuid(),
        ...(nodeId ? { nodeId } : {}),
        ...(action === 'retry' || action === 'retry_review_codex'
          ? { accessMode: state.accessMode }
          : {})
      }
    })
    const labels: Record<TeamTaskDecisionAction, string> = {
      retry: '已重试当前步骤',
      retry_review_codex: '已切 Codex 重新审查',
      escalate: '已升级模型继续执行',
      cancel: '已终止本轮任务',
      ask_leader: '已交由负责人重新协调'
    }
    toast.success(labels[action])
    if (state.selectedRoomId) {
      await loadTeamRoomDetail(state.selectedRoomId)
    }
    await refreshTeamDashboard(true)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '决策操作失败')
  } finally {
    patchTeamChatState({ submittingAction: false })
  }
}

export async function renameTeamRoom(room: TeamRoomSummary, nextTitle: string): Promise<void> {
  try {
    await deliveryMutate(
      `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(room.id)}/title`,
      { body: { title: nextTitle, expectedTitle: room.title } }
    )
    toast.success('群聊标题已更新')
    await refreshTeamDashboard(true)
    if (getTeamChatState().selectedRoomId === room.id) {
      await loadTeamRoomDetail(room.id)
    }
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '重命名失败')
  }
}

export async function performTeamRoomAction(
  roomId: string,
  endpoint: 'action' | 'retry' | 'fallback' | 'delete',
  body: Record<string, unknown> = {}
): Promise<void> {
  if (getTeamChatState().submittingAction) {
    return
  }
  patchTeamChatState({ submittingAction: true })
  try {
    const payload =
      endpoint === 'action' && body.action === 'rerun' && !body.requestId
        ? { ...body, requestId: createNonSecureContextUuid() }
        : body
    const res = await deliveryMutate<TeamRoomDetail>(
      `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(roomId)}/${endpoint}`,
      { body: payload }
    )
    const msg =
      endpoint === 'delete'
        ? '已删除群聊'
        : endpoint === 'fallback'
          ? '已切换备用模型继续执行'
          : endpoint === 'action' && body.action === 'cancel'
            ? '已停止当前执行'
            : endpoint === 'action' && body.action === 'rerun'
              ? '已重新发起本轮任务'
              : endpoint === 'action' && body.action === 'pause'
                ? '已请求暂停执行'
                : endpoint === 'action' && body.action === 'continue'
                  ? '已继续执行'
                  : '操作已提交'
    toast.success(msg)
    const current = getTeamChatState()
    if (endpoint === 'delete') {
      patchTeamChatState({
        ...(current.selectedRoomId === roomId ? { selectedRoomId: '', detail: null } : {}),
        questionTarget: null
      })
    } else if (res?.room?.id && current.selectedRoomId === roomId) {
      patchTeamChatState({ detail: res })
    }
    await refreshTeamDashboard(true)
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '操作失败')
  } finally {
    patchTeamChatState({ submittingAction: false })
  }
}

export async function saveTeamMemberConfig(nextConfig: TeamConfig): Promise<boolean> {
  patchTeamChatState({ savingConfig: true })
  try {
    const saved = await deliveryMutate<TeamConfig>('/api/agent-runtimes/group-chat/config', {
      method: 'PUT',
      body: {
        expectedRevision: nextConfig.revision,
        name: nextConfig.name,
        members: nextConfig.members
      }
    })
    if (saved) {
      patchTeamChatState({ config: saved })
    }
    toast.success('团队岗位与模型配置已保存')
    await refreshTeamDashboard(true)
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '保存团队配置失败')
    return false
  } finally {
    patchTeamChatState({ savingConfig: false })
  }
}
