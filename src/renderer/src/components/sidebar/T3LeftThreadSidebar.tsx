import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import { useShallow } from '@/store/shallow'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { useRepos } from '@/store/repos/use-repository-catalog'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { useAiVaultSessionRefresh } from '../right-sidebar/ai-vault/scanning/ai-vault-session-refresh'
import { useAiVaultSessionLaunchActions } from '../right-sidebar/ai-vault/session-actions/ai-vault-session-launch-actions'
import { useAiVaultOriginalPaneActions } from '../right-sidebar/ai-vault/session-actions/ai-vault-original-pane-actions'
import { useAiVaultPanelSessionResume } from '../right-sidebar/ai-vault/session-actions/use-ai-vault-panel-session-resume'
import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { useDeliveryProjectCatalog } from '../delivery/lib/delivery-project-catalog'
import {
  refreshExternalCodexLocks,
  useExternalCodexLocks
} from '../delivery/lib/external-codex-locks-store'
import { launchOrcaAgentTask } from '../delivery/lib/orca-bridge'
import {
  buildPortableHandoffBrief,
  isIsolatedDeliveryCwd,
  resolveThreadProjectMeta,
  setWorkspaceMainSurface,
  toggleT3SideChatOpen,
  useT3SidebarState,
  type ThreadProjectMeta
} from './t3-thread-state'
import {
  ensureRepoForOrphanedStructuredSession,
  ensureWorktreeForUnregisteredSessionCwd,
  focusLiveStructuredSession,
  focusRunningPaneItem,
  resolveFreshSessionResumeInChat,
  resumeCliSessionInTerminalFromFreshStore
} from './t3-thread-open'
import { T3SidebarFilterBar, T3SidebarUtilityFooter } from './T3SidebarChrome'
import { T3ThreadFeed } from './T3ThreadFeed'
import { buildThreadLiveLookup, type ActiveRunningPaneItem } from './t3-thread-live-state'

const INITIAL_VISIBLE = 60

export function T3LeftThreadSidebar(): React.JSX.Element {
  const { layoutMode, pinnedIds, settledIds, sideChatOpen } = useT3SidebarState()
  const [query, setQuery] = useState('')
  const [agentFilter, setAgentFilter] = useState<'all' | AiVaultAgent>('all')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [settledExpanded, setSettledExpanded] = useState(false)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(() => new Set())
  const { projects: catalogProjects } = useDeliveryProjectCatalog()
  const externalCodexLocks = useExternalCodexLocks(true)

  const repos = useRepos()
  const allWorktrees = useAllWorktrees()
  const storeSlice = useAppStore(
    useShallow((s) => ({
      activeWorktreeId: s.activeWorktreeId,
      activeTabType: s.activeTabType,
      activeTabId: s.activeTabId,
      getActiveTab: s.getActiveTab,
      agentStatusByPaneKey: s.agentStatusByPaneKey,
      unreadAgentCompletionPanes: s.unreadAgentCompletionPanes,
      unifiedTabsByWorktree: s.unifiedTabsByWorktree,
      tabsByWorktree: s.tabsByWorktree,
      terminalLayoutsByTabId: s.terminalLayoutsByTabId,
      projects: s.projects,
      settings: s.settings,
      folderWorkspaces: selectFolderWorkspaces(s),
      projectGroups: s.projectGroups,
      repos: s.repos,
      worktreesByRepo: selectWorktreesByRepo(s),
      rightSidebarOpen: s.rightSidebarOpen,
      rightSidebarTab: s.rightSidebarTab
    }))
  )

  // Keep right sidebar clean for code/Diff/Checks; never duplicate sessions on the right.
  useEffect(() => {
    const s = useAppStore.getState()
    if (s.rightSidebarOpen && s.rightSidebarTab === 'vault') {
      s.setRightSidebarTab('explorer')
      s.setRightSidebarOpen(false)
    }
  }, [])

  const activeWorktree = useMemo(
    () => allWorktrees.find((w) => w.id === storeSlice.activeWorktreeId) ?? allWorktrees[0] ?? null,
    [allWorktrees, storeSlice.activeWorktreeId]
  )

  const { sessions, loading, refresh } = useAiVaultSessionRefresh([], 'local', 250, false)
  const paneActions = useAiVaultOriginalPaneActions()
  const liveLookup = useMemo(() => buildThreadLiveLookup(storeSlice), [storeSlice])
  const runningItems = useMemo(
    () => liveLookup.collectRunningItems(sessions),
    [liveLookup, sessions]
  )
  const hasWorkingItems = runningItems.some((item) => item.category === 'working')
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!hasWorkingItems) {
      return
    }
    setNowMs(Date.now())
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasWorkingItems])
  const { getSessionResumeState, getSessionResumeInChat } = useAiVaultPanelSessionResume({
    sessions,
    repos,
    allWorktrees,
    workspaceId: activeWorktree?.id ?? null,
    resumeTargetState: storeSlice
  })
  const launchActions = useAiVaultSessionLaunchActions({
    activeWorktree,
    activeWorktreeId: activeWorktree?.id ?? null,
    targetState: storeSlice,
    agentCmdOverrides: storeSlice.settings?.agentCmdOverrides
  })

  const enriched = useMemo(
    () =>
      sessions
        .filter((session) => !(session.cwd || '').includes('delivery-translate-'))
        .map((session) => ({
          session,
          project: resolveThreadProjectMeta(session, repos, catalogProjects)
        })),
    [catalogProjects, repos, sessions]
  )

  const availableAgents = useMemo(() => {
    const counts = new Map<AiVaultAgent, number>()
    for (const item of enriched) {
      counts.set(item.session.agent, (counts.get(item.session.agent) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  }, [enriched])

  const availableProjects = useMemo(() => {
    const map = new Map<string, ThreadProjectMeta & { count: number }>()
    for (const item of enriched) {
      const existing = map.get(item.project.key)
      if (existing) {
        existing.count += 1
      } else {
        map.set(item.project.key, { ...item.project, count: 1 })
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count)
  }, [enriched])

  const effectiveProjectFilter =
    projectFilter === 'all' || availableProjects.some((p) => p.key === projectFilter)
      ? projectFilter
      : 'all'
  const effectiveAgentFilter =
    agentFilter === 'all' || availableAgents.some(([agent]) => agent === agentFilter)
      ? agentFilter
      : 'all'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return enriched.filter(({ session, project }) => {
      if (effectiveAgentFilter !== 'all' && session.agent !== effectiveAgentFilter) {
        return false
      }
      if (effectiveProjectFilter !== 'all' && project.key !== effectiveProjectFilter) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        session.title.toLowerCase().includes(q) ||
        project.name.toLowerCase().includes(q) ||
        (session.branch ?? '').toLowerCase().includes(q) ||
        (session.model ?? '').toLowerCase().includes(q)
      )
    })
  }, [enriched, effectiveAgentFilter, effectiveProjectFilter, query])

  const { pinnedList, activeList, settledList } = useMemo(() => {
    const pinned: typeof filtered = []
    const active: typeof filtered = []
    const settled: typeof filtered = []
    for (const entry of filtered) {
      if (settledIds.has(entry.session.id)) {
        settled.push(entry)
      } else if (pinnedIds.has(entry.session.id)) {
        pinned.push(entry)
      } else {
        active.push(entry)
      }
    }
    return { pinnedList: pinned, activeList: active, settledList: settled }
  }, [filtered, pinnedIds, settledIds])

  const groupedActive = useMemo(() => {
    if (layoutMode !== 'grouped') {
      return []
    }
    const groups = new Map<string, { project: ThreadProjectMeta; items: typeof activeList }>()
    for (const item of activeList) {
      const existing = groups.get(item.project.key)
      if (existing) {
        existing.items.push(item)
      } else {
        groups.set(item.project.key, { project: item.project, items: [item] })
      }
    }
    return [...groups.values()]
  }, [activeList, layoutMode])

  const handleOpenChat = useCallback(
    (session: AiVaultSession) => {
      setWorkspaceMainSurface('orca')
      useAppStore.getState().setActiveView('terminal')
      if (focusLiveStructuredSession(liveLookup.resolveSession(session))) {
        return
      }
      const target = paneActions.getOriginalPaneTarget(session)
      if (target) {
        paneActions.jumpToOriginalPane(session)
        return
      }
      if (session.structuredSession) {
        const { workspaceId } = session.structuredSession
        void ensureRepoForOrphanedStructuredSession(workspaceId, catalogProjects)
          .catch(() => {})
          .finally(() => {
            launchActions.handleResume(session)
          })
        return
      }
      const resumeState = getSessionResumeState(session)
      const isLocalSession =
        !session.executionHostId || session.executionHostId === LOCAL_EXECUTION_HOST_ID
      if (isLocalSession && !resumeState.usesSessionWorktree) {
        void ensureWorktreeForUnregisteredSessionCwd(session, catalogProjects)
          .then((resolvedWorktreeId) => {
            if (resolvedWorktreeId) {
              const freshInChat = resolveFreshSessionResumeInChat(session, resolvedWorktreeId)
              if (freshInChat.available) {
                launchActions.handleResumeInNewChat(session, freshInChat.workspaceId)
                return
              }
              resumeCliSessionInTerminalFromFreshStore(session, resolvedWorktreeId)
              return
            }
            const inChat = getSessionResumeInChat(session)
            if (inChat.available) {
              launchActions.handleResumeInNewChat(session, inChat.workspaceId)
              return
            }
            resumeCliSessionInTerminalFromFreshStore(
              session,
              resumeState.worktreeId ?? activeWorktree?.id
            )
          })
          .catch(() => {
            launchActions.handleResume(session, resumeState.worktreeId ?? activeWorktree?.id)
          })
        return
      }
      const inChat = getSessionResumeInChat(session)
      if (inChat.available) {
        launchActions.handleResumeInNewChat(session, inChat.workspaceId)
        return
      }
      launchActions.handleResume(session, resumeState.worktreeId ?? activeWorktree?.id)
    },
    [
      activeWorktree?.id,
      catalogProjects,
      getSessionResumeInChat,
      getSessionResumeState,
      launchActions,
      liveLookup,
      paneActions
    ]
  )

  const handleSelectRunningItem = useCallback(
    (item: ActiveRunningPaneItem): void => {
      if (item.matchedSession) {
        handleOpenChat(item.matchedSession)
        return
      }
      focusRunningPaneItem(item)
    },
    [handleOpenChat]
  )

  const isSessionActive = useCallback(
    (session: AiVaultSession): boolean => Boolean(liveLookup.resolveSession(session)?.focused),
    [liveLookup]
  )

  const handleOpenTerminal = useCallback(
    (session: AiVaultSession) => {
      setWorkspaceMainSurface('orca')
      useAppStore.getState().setActiveView('terminal')
      const resumeState = getSessionResumeState(session)
      const targetWorktreeId = resumeState.worktreeId ?? activeWorktree?.id
      if (session.structuredSession) {
        if (targetWorktreeId) {
          launchActions.handleResumeInNewCli(session, targetWorktreeId)
        } else {
          launchActions.handleResume(session)
        }
        return
      }
      const isLocalSession =
        !session.executionHostId || session.executionHostId === LOCAL_EXECUTION_HOST_ID
      if (isLocalSession && !resumeState.usesSessionWorktree) {
        void ensureWorktreeForUnregisteredSessionCwd(session, catalogProjects)
          .then((resolvedWorktreeId) => {
            resumeCliSessionInTerminalFromFreshStore(
              session,
              resolvedWorktreeId ?? targetWorktreeId
            )
          })
          .catch(() => {
            launchActions.handleResume(session, targetWorktreeId)
          })
        return
      }
      launchActions.handleResume(session, targetWorktreeId)
    },
    [activeWorktree?.id, catalogProjects, getSessionResumeState, launchActions]
  )

  const handlePortableHandoff = useCallback((session: AiVaultSession) => {
    void launchOrcaAgentTask({
      name: `handoff-${session.title.slice(0, 24)}`,
      prompt: buildPortableHandoffBrief(session),
      repoPath: session.cwd && !isIsolatedDeliveryCwd(session.cwd) ? session.cwd : undefined
    })
  }, [])

  const toggleProjectGroup = useCallback((key: string): void => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-left-sidebar-sessions="">
      <T3SidebarFilterBar
        query={query}
        layoutMode={layoutMode}
        loading={loading}
        totalCount={sessions.length}
        agentFilter={effectiveAgentFilter}
        projectFilter={effectiveProjectFilter}
        availableAgents={availableAgents}
        availableProjects={availableProjects}
        onQueryChange={(val) => {
          setQuery(val)
          setVisibleCount(INITIAL_VISIBLE)
        }}
        onAgentFilterChange={setAgentFilter}
        onProjectFilterChange={setProjectFilter}
        onRefresh={() => {
          void refresh({ force: true })
          void refreshExternalCodexLocks(true)
        }}
      />

      <T3ThreadFeed
        loading={loading}
        totalSessions={sessions.length}
        filteredCount={filtered.length}
        layoutMode={layoutMode}
        runningItems={runningItems}
        focusedPaneKey={liveLookup.focusedPaneKey}
        nowMs={nowMs}
        pinnedList={pinnedList}
        activeList={activeList}
        groupedActive={groupedActive}
        settledList={settledList}
        visibleCount={visibleCount}
        settledExpanded={settledExpanded}
        collapsedProjects={collapsedProjects}
        getLiveStatus={liveLookup.resolveSession}
        getExternalLock={(s) =>
          s.agent === 'codex' ? (externalCodexLocks[s.sessionId] ?? null) : null
        }
        isSessionActive={isSessionActive}
        onSelectRunningItem={handleSelectRunningItem}
        onShowMore={() => setVisibleCount((n) => n + 60)}
        onToggleSettledExpanded={() => setSettledExpanded((v) => !v)}
        onToggleProjectGroup={toggleProjectGroup}
        onOpenChat={handleOpenChat}
        onOpenTerminal={handleOpenTerminal}
        onPortableHandoff={handlePortableHandoff}
      />

      <T3SidebarUtilityFooter
        activeWorktreePath={activeWorktree?.path}
        sideChatOpen={sideChatOpen}
        onToggleSideChat={toggleT3SideChatOpen}
      />
    </div>
  )
}
