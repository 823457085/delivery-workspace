import { describe, expect, it } from 'vitest'
import { chatPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import {
  buildThreadLiveLookup,
  countSidebarLiveExecutions,
  formatLiveElapsedCompact,
  type ThreadLiveStateStoreSlice
} from './t3-thread-live-state'

function makeSession(overrides: Partial<AiVaultSession> = {}): AiVaultSession {
  return {
    id: 'codex:01a2-thread',
    agent: 'codex',
    sessionId: '01a2-thread',
    executionHostId: LOCAL_EXECUTION_HOST_ID,
    title: 'https://confluence.hahabianli.com/spaces/SOP/pages/5753',
    cwd: '/repo',
    branch: null,
    model: null,
    filePath: '/tmp/rollout.jsonl',
    codexHome: null,
    createdAt: '2026-12-14T10:00:00.000Z',
    modifiedAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    messageCount: 12,
    totalTokens: 100,
    previewMessages: [],
    queuedMessageCount: 0,
    subagentTranscriptCount: 0,
    resumeCommand: '',
    subagent: null,
    ...overrides
  }
}

function makeStatusEntry(overrides: Partial<AgentStatusEntry> = {}): AgentStatusEntry {
  return {
    state: 'working',
    prompt: '你好',
    updatedAt: 100_000,
    stateStartedAt: 95_000,
    agentType: 'codex',
    paneKey: chatPaneKey('orca-session-1'),
    worktreeId: 'wt-1',
    tabId: 'tab-1',
    stateHistory: [],
    ...overrides
  }
}

function makeSlice(
  entries: AgentStatusEntry[],
  overrides: Partial<ThreadLiveStateStoreSlice> = {}
): ThreadLiveStateStoreSlice {
  return {
    agentStatusByPaneKey: acceptedAgentStatuses(entries.map((entry) => [entry.paneKey, entry])),
    unreadAgentCompletionPanes: {},
    unifiedTabsByWorktree: {},
    activeWorktreeId: 'wt-1',
    activeTabType: 'agent-session',
    activeTabId: 'tab-1',
    tabsByWorktree: {},
    terminalLayoutsByTabId: {},
    getActiveTab: () => null,
    ...overrides
  }
}

describe('t3-thread-live-state', () => {
  it('matches working structured sessions by structuredSession.sessionId and providerSession.id', () => {
    const entry = makeStatusEntry({
      paneKey: chatPaneKey('orca-session-1'),
      providerSession: { key: 'session_id', id: '01a2-thread' },
      toolName: 'Bash',
      turnStartedAt: 95_000
    })
    const slice = makeSlice([entry], {
      getActiveTab: () =>
        ({
          id: 'tab-1',
          worktreeId: 'wt-1',
          contentType: 'agent-session',
          entityId: 'orca-session-1',
          groupId: 'g-1',
          label: 'Confluence SOP'
        }) as never
    })
    const lookup = buildThreadLiveLookup(slice)

    // Matches even before AI Vault attaches structuredSession metadata.
    const unscanned = makeSession({ structuredSession: undefined })
    expect(lookup.resolveSession(unscanned)).toMatchObject({
      dotState: 'working',
      category: 'working',
      toolName: 'Bash',
      focused: true
    })

    // Matches directly via structuredSession.sessionId even if providerSession differs or is absent.
    const structuredOnlyEntry = makeStatusEntry({
      paneKey: chatPaneKey('orca-session-2'),
      state: 'waiting',
      providerSession: undefined
    })
    const lookup2 = buildThreadLiveLookup(makeSlice([structuredOnlyEntry]))
    const structuredSession = makeSession({
      sessionId: 'other-provider-id',
      structuredSession: { sessionId: 'orca-session-2', workspaceId: 'wt-1' }
    })
    expect(lookup2.resolveSession(structuredSession)).toMatchObject({
      dotState: 'waiting',
      category: 'attention',
      focused: false
    })
  })

  it('surfaces both matched and newly-created unindexed running tabs in collectRunningItems', () => {
    const workingMatched = makeStatusEntry({
      paneKey: chatPaneKey('s-matched'),
      providerSession: { key: 'session_id', id: '01a2-thread' },
      state: 'working',
      turnStartedAt: 90_000
    })
    const waitingBrandNew = makeStatusEntry({
      paneKey: chatPaneKey('s-new'),
      state: 'waiting',
      terminalTitle: '新建排查任务',
      turnStartedAt: 99_000
    })
    const slice = makeSlice([workingMatched, waitingBrandNew])
    const lookup = buildThreadLiveLookup(slice)
    const session = makeSession()

    const running = lookup.collectRunningItems([session])
    expect(running).toHaveLength(2)
    // Attention items sort ahead of working items.
    expect(running[0]).toMatchObject({
      paneKey: chatPaneKey('s-new'),
      category: 'attention',
      title: '新建排查任务'
    })
    expect(running[1]).toMatchObject({
      paneKey: chatPaneKey('s-matched'),
      category: 'working',
      matchedSession: session
    })
    expect(countSidebarLiveExecutions(slice.agentStatusByPaneKey)).toEqual({
      workingCount: 1,
      attentionCount: 1
    })
  })

  it('tracks unread completions and formats compact elapsed durations', () => {
    const doneEntry = makeStatusEntry({
      paneKey: chatPaneKey('s-done'),
      state: 'done',
      providerSession: { key: 'session_id', id: 'done-thread' }
    })
    const lookup = buildThreadLiveLookup(
      makeSlice([doneEntry], {
        unreadAgentCompletionPanes: { [chatPaneKey('s-done')]: true }
      })
    )
    expect(lookup.resolveSession(makeSession({ sessionId: 'done-thread' }))?.category).toBe(
      'unread'
    )
    expect(formatLiveElapsedCompact(100_000, 105_400)).toBe('5s')
    expect(formatLiveElapsedCompact(100_000, 172_000)).toBe('1m 12s')
    expect(formatLiveElapsedCompact(100_000, 4_000_000)).toBe('1h 05m')
  })

  it('keeps finished monitoring background-command threads out of active running counts and lists', () => {
    const monitoringEntry = makeStatusEntry({
      paneKey: chatPaneKey('s-monitor'),
      providerSession: { key: 'session_id', id: 'monitor-thread' },
      state: 'working',
      workingMode: 'monitoring',
      turnStartedAt: 50_000
    })
    const slice = makeSlice([monitoringEntry])
    const lookup = buildThreadLiveLookup(slice)
    const session = makeSession({ sessionId: 'monitor-thread' })

    expect(lookup.resolveSession(session)).toMatchObject({
      dotState: 'monitoring',
      category: 'monitoring'
    })
    expect(lookup.collectRunningItems([session])).toHaveLength(0)
    expect(countSidebarLiveExecutions(slice.agentStatusByPaneKey)).toEqual({
      workingCount: 0,
      attentionCount: 0
    })

    // Unread finished monitoring turn still surfaces as unread until opened.
    const unreadLookup = buildThreadLiveLookup(
      makeSlice([monitoringEntry], {
        unreadAgentCompletionPanes: { [chatPaneKey('s-monitor')]: true }
      })
    )
    expect(unreadLookup.resolveSession(session)?.category).toBe('unread')
  })
})
