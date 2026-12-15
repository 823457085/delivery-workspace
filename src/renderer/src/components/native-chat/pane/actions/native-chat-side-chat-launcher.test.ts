import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  toastMessage: vi.fn(),
  launchAgentInNewTabWithOutcome: vi.fn(),
  requestNativeChatComposerFocus: vi.fn(),
  captureNativeChatComposerFocusIntent: vi.fn(() => ({ id: 'focus-1' })),
  findSiblingGroupId: vi.fn(),
  createEmptySplitGroup: vi.fn(),
  closeEmptyGroup: vi.fn(),
  focusGroup: vi.fn(),
  recordFeatureInteraction: vi.fn(),
  storeState: {
    layoutByWorktree: {} as Record<string, unknown>,
    createEmptySplitGroup: vi.fn(),
    closeEmptyGroup: vi.fn(),
    focusGroup: vi.fn(),
    recordFeatureInteraction: vi.fn()
  }
}))

vi.mock('sonner', () => ({ toast: { message: mocks.toastMessage } }))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => mocks.storeState
  }
}))
vi.mock('../../composer/focus/native-chat-composer-focus-intent', () => ({
  captureNativeChatComposerFocusIntent: mocks.captureNativeChatComposerFocusIntent,
  requestNativeChatComposerFocus: mocks.requestNativeChatComposerFocus
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab', () => ({
  launchAgentInNewTabWithOutcome: mocks.launchAgentInNewTabWithOutcome
}))
vi.mock('../../../../../../shared/workspace-layout/tab-groups/tab-group-layout-tree', () => ({
  findSiblingGroupId: mocks.findSiblingGroupId
}))

import {
  openBlankNativeSideChat,
  openContextNativeSideChat
} from './native-chat-side-chat-launcher'

describe('native-chat-side-chat-launcher', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.storeState.layoutByWorktree = { 'wt-1': { kind: 'leaf', groupId: 'g-left' } }
    mocks.storeState.createEmptySplitGroup = mocks.createEmptySplitGroup
    mocks.storeState.closeEmptyGroup = mocks.closeEmptyGroup
    mocks.storeState.focusGroup = mocks.focusGroup
    mocks.storeState.recordFeatureInteraction = mocks.recordFeatureInteraction
  })

  it('creates a right split group and launches a fresh native chat when no sibling pane exists', () => {
    mocks.findSiblingGroupId.mockReturnValue(null)
    mocks.createEmptySplitGroup.mockReturnValue('g-right')
    mocks.launchAgentInNewTabWithOutcome.mockReturnValue({
      surface: { kind: 'local-chat', tabId: 'tab-new' }
    })

    const fallback = vi.fn()
    const ok = openBlankNativeSideChat({
      worktreeId: 'wt-1',
      groupId: 'g-left',
      agent: 'codex',
      onFallbackSplitRight: fallback
    })

    expect(ok).toBe(true)
    expect(fallback).not.toHaveBeenCalled()
    expect(mocks.createEmptySplitGroup).toHaveBeenCalledWith('wt-1', 'g-left', 'right', {
      activate: true
    })
    expect(mocks.launchAgentInNewTabWithOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: 'codex',
        requestedSurface: 'chat',
        worktreeId: 'wt-1',
        groupId: 'g-right',
        activate: true
      })
    )
    expect(mocks.requestNativeChatComposerFocus).toHaveBeenCalledWith('tab-new')
  })

  it('reuses an existing sibling split group instead of creating another column', () => {
    mocks.findSiblingGroupId.mockReturnValue('g-existing-right')
    mocks.launchAgentInNewTabWithOutcome.mockReturnValue({
      surface: { kind: 'local-chat', tabId: 'tab-2' }
    })

    const ok = openBlankNativeSideChat({
      worktreeId: 'wt-1',
      groupId: 'g-left',
      agent: 'antigravity',
      onFallbackSplitRight: vi.fn()
    })

    expect(ok).toBe(true)
    expect(mocks.createEmptySplitGroup).not.toHaveBeenCalled()
    expect(mocks.focusGroup).toHaveBeenCalledWith('wt-1', 'g-existing-right')
    expect(mocks.launchAgentInNewTabWithOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: 'antigravity',
        groupId: 'g-existing-right'
      })
    )
  })

  it('closes the newly created empty split group if launching the agent is refused', () => {
    mocks.findSiblingGroupId.mockReturnValue(null)
    mocks.createEmptySplitGroup.mockReturnValue('g-temp')
    mocks.launchAgentInNewTabWithOutcome.mockReturnValue({ refused: 'unavailable' })

    const ok = openBlankNativeSideChat({
      worktreeId: 'wt-1',
      groupId: 'g-left',
      agent: 'codex',
      onFallbackSplitRight: vi.fn()
    })

    expect(ok).toBe(false)
    expect(mocks.closeEmptyGroup).toHaveBeenCalledWith('wt-1', 'g-temp')
  })

  it('surfaces refusal reasons via toast when opening a context side chat fails', async () => {
    const open = vi.fn().mockResolvedValue({ refused: '收到第一条回复后可用' })
    const ok = await openContextNativeSideChat({
      notReadyReason: '收到第一条回复后可用',
      opening: false,
      finishedForkItemId: null,
      open,
      reportForkPoint: vi.fn()
    })

    expect(ok).toBe(false)
    expect(mocks.toastMessage).toHaveBeenCalledWith('收到第一条回复后可用')
  })
})
