import {
  chatPaneKey,
  chatPaneKeySessionId
} from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { agentRowDisplayDotState } from '../../../../shared/agent-row-dot-state'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { isTerminalLeafId, makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AgentDotState } from '@/components/agent/status/AgentStateDot'
import { promptsMatchSession } from '@/components/right-sidebar/ai-vault/session-actions/ai-vault-original-pane'
import type { AppState } from '@/store/types'

export type ThreadLiveCategory = 'working' | 'attention' | 'monitoring' | 'unread' | 'failed'

export type ThreadLiveStatus = {
  dotState: AgentDotState
  category: ThreadLiveCategory | null
  paneKey: string
  worktreeId?: string
  tabId?: string
  stateStartedAt?: number
  toolName?: string
  unread: boolean
  focused: boolean
}

export type ActiveRunningPaneItem = {
  paneKey: string
  category: 'working' | 'attention'
  dotState: AgentDotState
  title: string
  agent?: string
  worktreeId?: string
  tabId?: string
  structuredSessionId?: string
  stateStartedAt?: number
  toolName?: string
  matchedSession?: AiVaultSession
}

export type ThreadLiveStateStoreSlice = Pick<
  AppState,
  | 'agentStatusByPaneKey'
  | 'unreadAgentCompletionPanes'
  | 'unifiedTabsByWorktree'
  | 'activeWorktreeId'
  | 'activeTabType'
  | 'activeTabId'
  | 'tabsByWorktree'
  | 'terminalLayoutsByTabId'
  | 'getActiveTab'
>

export type ThreadLiveLookup = {
  focusedPaneKey: string | null
  resolveSession: (session: AiVaultSession) => ThreadLiveStatus | null
  collectRunningItems: (sessions: readonly AiVaultSession[]) => ActiveRunningPaneItem[]
}

export function classifyLiveCategory(
  dotState: AgentDotState,
  unread: boolean
): ThreadLiveCategory | null {
  if (dotState === 'working') {
    return 'working'
  }
  if (dotState === 'permission' || dotState === 'waiting' || dotState === 'blocked') {
    return 'attention'
  }
  if (dotState === 'failed') {
    return 'failed'
  }
  if (dotState === 'monitoring') {
    return unread ? 'unread' : 'monitoring'
  }
  return dotState === 'done' && unread ? 'unread' : null
}

export function formatLiveElapsedCompact(startedAtMs: number | undefined, nowMs: number): string {
  if (!startedAtMs || !Number.isFinite(startedAtMs)) {
    return ''
  }
  const seconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000))
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) {
    return `${minutes}m ${seconds % 60}s`
  }
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

export function resolveFocusedPaneKey(state: ThreadLiveStateStoreSlice): string | null {
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return null
  }
  const activeUnified = state.getActiveTab(worktreeId)
  if (activeUnified?.contentType === 'agent-session') {
    return chatPaneKey(activeUnified.entityId)
  }
  if (state.activeTabType === 'terminal' && state.activeTabId) {
    const belongs = (state.tabsByWorktree[worktreeId] ?? []).some(
      (tab) => tab.id === state.activeTabId
    )
    if (!belongs) {
      return null
    }
    const leaf = state.terminalLayoutsByTabId[state.activeTabId]?.activeLeafId
    if (leaf && isTerminalLeafId(leaf)) {
      return makePaneKey(state.activeTabId, leaf)
    }
  }
  return null
}

const providerKey = (agent: string, sessionId: string): string => `${agent}\u0000${sessionId}`

const categoryRank = (category: ThreadLiveCategory | null): number =>
  category === 'attention'
    ? 5
    : category === 'working'
      ? 4
      : category === 'failed'
        ? 3
        : category === 'unread'
          ? 2
          : category === 'monitoring'
            ? 1
            : 0

export function countSidebarLiveExecutions(statuses: AppState['agentStatusByPaneKey']): {
  workingCount: number
  attentionCount: number
} {
  let workingCount = 0
  let attentionCount = 0
  for (const entry of statuses.values()) {
    if (!entry) {
      continue
    }
    const dotState = agentRowDisplayDotState({ state: entry.state, entry })
    if (dotState === 'working') {
      workingCount += 1
    } else if (dotState === 'permission' || dotState === 'waiting' || dotState === 'blocked') {
      attentionCount += 1
    }
  }
  return { workingCount, attentionCount }
}

function findStructuredTabBySessionId(
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[]>>,
  sessionId: string
): Tab | null {
  for (const tabs of Object.values(unifiedTabsByWorktree)) {
    const found = tabs.find(
      (tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId
    )
    if (found) {
      return found
    }
  }
  return null
}

function pushToMap<T>(map: Map<string, T[]>, key: string, item: T): void {
  const existing = map.get(key)
  if (existing) {
    existing.push(item)
  } else {
    map.set(key, [item])
  }
}

export function buildThreadLiveLookup(state: ThreadLiveStateStoreSlice): ThreadLiveLookup {
  const focusedPaneKey = resolveFocusedPaneKey(state)
  const byPaneKey = new Map<string, AgentStatusEntry>()
  const byProvider = new Map<string, AgentStatusEntry[]>()
  const withoutProviderByAgent = new Map<string, AgentStatusEntry[]>()

  for (const entry of state.agentStatusByPaneKey.values()) {
    if (!entry) {
      continue
    }
    byPaneKey.set(entry.paneKey, entry)
    if (entry.agentType && entry.providerSession?.id) {
      pushToMap(byProvider, providerKey(entry.agentType, entry.providerSession.id), entry)
    } else if (entry.agentType && entry.providerSession === undefined) {
      pushToMap(withoutProviderByAgent, entry.agentType, entry)
    }
  }

  const toStatus = (entry: AgentStatusEntry): ThreadLiveStatus => {
    const dotState = agentRowDisplayDotState({ state: entry.state, entry })
    const unread = Boolean(state.unreadAgentCompletionPanes[entry.paneKey])
    return {
      dotState,
      category: classifyLiveCategory(dotState, unread),
      paneKey: entry.paneKey,
      worktreeId: entry.worktreeId,
      tabId: entry.tabId,
      stateStartedAt: entry.turnStartedAt ?? entry.stateStartedAt,
      toolName: entry.toolName,
      unread,
      focused: focusedPaneKey === entry.paneKey
    }
  }

  const resolveSession = (session: AiVaultSession): ThreadLiveStatus | null => {
    const structuredId = session.structuredSession?.sessionId
    if (structuredId) {
      const paneKey = chatPaneKey(structuredId)
      const directStructured = byPaneKey.get(paneKey)
      if (directStructured) {
        return toStatus(directStructured)
      }
      if (focusedPaneKey === paneKey) {
        return {
          dotState: 'idle',
          category: null,
          paneKey,
          worktreeId: session.structuredSession?.workspaceId,
          unread: false,
          focused: true
        }
      }
    }
    const directProvider = byProvider.get(providerKey(session.agent, session.sessionId))
    if (directProvider?.length) {
      const picked = directProvider.reduce((best, candidate) => {
        const bestStatus = toStatus(best)
        const nextStatus = toStatus(candidate)
        const bestScore = categoryRank(bestStatus.category) * 10 + (bestStatus.focused ? 1 : 0)
        const nextScore = categoryRank(nextStatus.category) * 10 + (nextStatus.focused ? 1 : 0)
        return nextScore > bestScore ? candidate : best
      })
      return toStatus(picked)
    }
    const promptMatches = (withoutProviderByAgent.get(session.agent) ?? []).filter((entry) =>
      promptsMatchSession(session, entry)
    )
    return promptMatches.length === 1 ? toStatus(promptMatches[0]!) : null
  }

  const collectRunningItems = (sessions: readonly AiVaultSession[]): ActiveRunningPaneItem[] => {
    const seen = new Set<string>()
    const items: ActiveRunningPaneItem[] = []
    for (const session of sessions) {
      const status = resolveSession(session)
      if (
        !status ||
        (status.category !== 'working' && status.category !== 'attention') ||
        seen.has(status.paneKey)
      ) {
        continue
      }
      seen.add(status.paneKey)
      items.push({
        paneKey: status.paneKey,
        category: status.category,
        dotState: status.dotState,
        title: session.title || '未命名会话',
        agent: session.agent,
        worktreeId: status.worktreeId ?? session.structuredSession?.workspaceId,
        tabId: status.tabId,
        structuredSessionId:
          session.structuredSession?.sessionId ?? chatPaneKeySessionId(status.paneKey) ?? undefined,
        stateStartedAt: status.stateStartedAt,
        toolName: status.toolName,
        matchedSession: session
      })
    }
    for (const entry of byPaneKey.values()) {
      if (seen.has(entry.paneKey)) {
        continue
      }
      const dotState = agentRowDisplayDotState({ state: entry.state, entry })
      const category = classifyLiveCategory(dotState, false)
      if (category !== 'working' && category !== 'attention') {
        continue
      }
      const structuredSessionId = chatPaneKeySessionId(entry.paneKey) ?? undefined
      const tab = structuredSessionId
        ? findStructuredTabBySessionId(state.unifiedTabsByWorktree, structuredSessionId)
        : null
      items.push({
        paneKey: entry.paneKey,
        category,
        dotState,
        title:
          tab?.label?.trim() ||
          entry.terminalTitle?.trim() ||
          entry.prompt?.trim() ||
          '正在运行的会话',
        agent: entry.agentType,
        worktreeId: entry.worktreeId ?? tab?.worktreeId,
        tabId: entry.tabId ?? tab?.id,
        structuredSessionId,
        stateStartedAt: entry.turnStartedAt ?? entry.stateStartedAt,
        toolName: entry.toolName
      })
    }
    return items.sort((a, b) =>
      a.category !== b.category
        ? a.category === 'attention'
          ? -1
          : 1
        : (b.stateStartedAt ?? 0) - (a.stateStartedAt ?? 0)
    )
  }

  return { focusedPaneKey, resolveSession, collectRunningItems }
}
