import { toast } from 'sonner'
import { useAppStore } from '@/store'
import {
  captureNativeChatComposerFocusIntent,
  requestNativeChatComposerFocus
} from '../../composer/focus/native-chat-composer-focus-intent'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../../shared/workspace/identity/floating-workspace-id'
import { findSiblingGroupId } from '../../../../../../shared/workspace-layout/tab-groups/tab-group-layout-tree'
import type { NativeChatSideChat } from '../../messages/actions/use-native-chat-side-chat'

export type OpenBlankSideChatArgs = {
  worktreeId: string
  groupId: string
  agent?: AgentType
  executionHostId?: ExecutionHostId
  onFallbackSplitRight: () => void
}

/** Open a fresh native chat of the same agent in a right-hand split pane (reusing an existing sibling split if present). */
export function openBlankNativeSideChat({
  worktreeId,
  groupId,
  agent,
  executionHostId,
  onFallbackSplitRight
}: OpenBlankSideChatArgs): boolean {
  if (!agent || !isTuiAgent(agent) || worktreeId === FLOATING_TERMINAL_WORKTREE_ID) {
    onFallbackSplitRight()
    return false
  }
  const state = useAppStore.getState()
  const layout = state.layoutByWorktree[worktreeId]
  const existingSibling = layout ? findSiblingGroupId(layout, groupId) : null
  const createdGroupId = existingSibling
    ? null
    : state.createEmptySplitGroup(worktreeId, groupId, 'right', { activate: true })
  const targetGroupId = existingSibling ?? createdGroupId
  if (!targetGroupId) {
    onFallbackSplitRight()
    return false
  }
  if (existingSibling) {
    useAppStore.getState().focusGroup(worktreeId, existingSibling)
  }
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    focusIntent: captureNativeChatComposerFocusIntent(),
    requestedSurface: 'chat',
    ...(executionHostId ? { selectedExecutionHostId: executionHostId } : {}),
    agent,
    worktreeId,
    groupId: targetGroupId,
    activate: true
  })
  if (!outcome || 'refused' in outcome) {
    if (createdGroupId) {
      useAppStore.getState().closeEmptyGroup(worktreeId, createdGroupId)
    }
    return false
  }
  useAppStore.getState().recordFeatureInteraction('tab-splits')
  if (outcome.surface.kind === 'local-chat') {
    requestNativeChatComposerFocus(outcome.surface.tabId)
  }
  return true
}

export async function openContextNativeSideChat(
  sideChat: NativeChatSideChat | undefined
): Promise<boolean> {
  if (!sideChat) {
    return false
  }
  const result = await sideChat.open('')
  if ('refused' in result) {
    toast.message(result.refused)
    return false
  }
  return result.started
}
