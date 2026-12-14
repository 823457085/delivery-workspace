import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react'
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
import { launchOrcaAgentTask } from '../delivery/lib/orca-bridge'
import {
  buildPortableHandoffBrief,
  resolveThreadProjectMeta,
  toggleT3ThreadPinned,
  toggleT3ThreadSettled,
  useT3SidebarState,
  type ThreadProjectMeta
} from './t3-thread-state'
import { T3SidebarFilterBar, T3SidebarUtilityFooter } from './T3SidebarChrome'
import { T3MultiModelDialog } from './T3MultiModelDialog'
import { T3SideChatDrawer } from './T3SideChatDrawer'
import { T3ThreadRow } from './T3ThreadRow'

const INITIAL_VISIBLE = 60

export function T3LeftThreadSidebar(): React.JSX.Element {
  const { layoutMode, pinnedIds, settledIds } = useT3SidebarState()
  const [query, setQuery] = useState('')
  const [agentFilter, setAgentFilter] = useState<'all' | AiVaultAgent>('all')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [settledExpanded, setSettledExpanded] = useState(false)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(() => new Set())
  const [multiModelOpen, setMultiModelOpen] = useState(false)
  const [sideChatOpen, setSideChatOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey
      if (mod && event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        setSideChatOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const repos = useRepos()
  const allWorktrees = useAllWorktrees()
  const storeSlice = useAppStore(
    useShallow((s) => ({
      activeWorktreeId: s.activeWorktreeId,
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
          project: resolveThreadProjectMeta(session, repos)
        })),
    [sessions, repos]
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return enriched.filter(({ session, project }) => {
      if (agentFilter !== 'all' && session.agent !== agentFilter) {
        return false
      }
      if (projectFilter !== 'all' && project.key !== projectFilter) {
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
  }, [enriched, agentFilter, projectFilter, query])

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
      const target = paneActions.getOriginalPaneTarget(session)
      if (target) {
        paneActions.jumpToOriginalPane(session)
        return
      }
      if (session.structuredSession) {
        launchActions.handleResume(session)
        return
      }
      const inChat = getSessionResumeInChat(session)
      if (inChat.available) {
        launchActions.handleResumeInNewChat(session, inChat.workspaceId)
        return
      }
      const resumeState = getSessionResumeState(session)
      launchActions.handleResume(session, resumeState.worktreeId ?? activeWorktree?.id)
    },
    [activeWorktree?.id, getSessionResumeInChat, getSessionResumeState, launchActions, paneActions]
  )

  const handleOpenTerminal = useCallback(
    (session: AiVaultSession) => {
      const resumeState = getSessionResumeState(session)
      launchActions.handleResume(session, resumeState.worktreeId ?? activeWorktree?.id)
    },
    [activeWorktree?.id, getSessionResumeState, launchActions]
  )

  const handlePortableHandoff = useCallback((session: AiVaultSession) => {
    void launchOrcaAgentTask({
      name: `handoff-${session.title.slice(0, 24)}`,
      prompt: buildPortableHandoffBrief(session),
      repoPath:
        session.cwd && !session.cwd.includes('/.local/data/agent-runtimes/')
          ? session.cwd
          : undefined
    })
  }, [])

  const toggleProjectGroup = (key: string): void => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-left-sidebar-sessions="">
      <T3SidebarFilterBar
        query={query}
        layoutMode={layoutMode}
        loading={loading}
        totalCount={sessions.length}
        agentFilter={agentFilter}
        projectFilter={projectFilter}
        availableAgents={availableAgents}
        availableProjects={availableProjects}
        onQueryChange={(val) => {
          setQuery(val)
          setVisibleCount(INITIAL_VISIBLE)
        }}
        onAgentFilterChange={setAgentFilter}
        onProjectFilterChange={setProjectFilter}
        onRefresh={() => void refresh({ force: true })}
        onOpenMultiModel={() => setMultiModelOpen(true)}
      />

      {/* Scrollable Thread Feed: Pinned -> Active -> Settled shelf */}
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {loading && sessions.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" />
            正在同步本地与工作台会话...
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-muted-foreground">
            没有匹配的会话，点右上角 ✨ 可直接发起临时对话
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {pinnedList.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-worktree-sidebar-foreground/45">
                  置顶 · {pinnedList.length}
                </div>
                {pinnedList.map(({ session, project }) => (
                  <T3ThreadRow
                    key={session.id}
                    session={session}
                    project={project}
                    active={paneActions.isStructuredSessionOpen(session)}
                    pinned
                    settled={false}
                    onOpenChat={handleOpenChat}
                    onOpenTerminal={handleOpenTerminal}
                    onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                    onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                    onPortableHandoff={handlePortableHandoff}
                  />
                ))}
              </div>
            ) : null}

            {layoutMode === 'timeline' ? (
              <div className="flex flex-col gap-0.5">
                {activeList.slice(0, visibleCount).map(({ session, project }) => (
                  <T3ThreadRow
                    key={session.id}
                    session={session}
                    project={project}
                    active={paneActions.isStructuredSessionOpen(session)}
                    pinned={false}
                    settled={false}
                    onOpenChat={handleOpenChat}
                    onOpenTerminal={handleOpenTerminal}
                    onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                    onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                    onPortableHandoff={handlePortableHandoff}
                  />
                ))}
                {activeList.length > visibleCount ? (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + 60)}
                    className="mt-1 rounded-md py-1.5 text-center text-[11px] text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
                  >
                    显示更多（剩余 {activeList.length - visibleCount} 条）
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {groupedActive.map(({ project, items }) => {
                  const collapsed = collapsedProjects.has(project.key)
                  return (
                    <div key={project.key} className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => toggleProjectGroup(project.key)}
                        className="flex items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] font-semibold text-worktree-sidebar-foreground/75 hover:bg-worktree-sidebar-foreground/8"
                      >
                        {collapsed ? (
                          <ChevronRight className="size-3 shrink-0" />
                        ) : (
                          <ChevronDown className="size-3 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{project.name}</span>
                        <span className="font-mono text-[10px] opacity-60">{items.length}</span>
                      </button>
                      {!collapsed
                        ? items
                            .slice(0, 25)
                            .map(({ session }) => (
                              <T3ThreadRow
                                key={session.id}
                                session={session}
                                project={project}
                                active={paneActions.isStructuredSessionOpen(session)}
                                pinned={false}
                                settled={false}
                                compactProject
                                onOpenChat={handleOpenChat}
                                onOpenTerminal={handleOpenTerminal}
                                onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                                onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                                onPortableHandoff={handlePortableHandoff}
                              />
                            ))
                        : null}
                    </div>
                  )
                })}
              </div>
            )}

            {/* T3 Code's signature Settled collapsible shelf */}
            <div className="mt-1 border-t border-worktree-sidebar-border/60 pt-1.5">
              <button
                type="button"
                onClick={() => setSettledExpanded((v) => !v)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
              >
                <span>已归档 (Settled)</span>
                <span className="flex items-center gap-1 font-mono text-[11px]">
                  {settledList.length}
                  {settledExpanded ? (
                    <ChevronDown className="size-3" />
                  ) : (
                    <ChevronRight className="size-3" />
                  )}
                </span>
              </button>
              {settledExpanded && settledList.length > 0 ? (
                <div className="mt-1 flex flex-col gap-0.5">
                  {settledList.map(({ session, project }) => (
                    <T3ThreadRow
                      key={session.id}
                      session={session}
                      project={project}
                      active={paneActions.isStructuredSessionOpen(session)}
                      pinned={false}
                      settled
                      onOpenChat={handleOpenChat}
                      onOpenTerminal={handleOpenTerminal}
                      onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                      onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                      onPortableHandoff={handlePortableHandoff}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <T3SidebarUtilityFooter
        activeWorktreePath={activeWorktree?.path}
        sideChatOpen={sideChatOpen}
        onToggleSideChat={() => setSideChatOpen((prev) => !prev)}
      />
      <T3MultiModelDialog open={multiModelOpen} onOpenChange={setMultiModelOpen} />
      <T3SideChatDrawer open={sideChatOpen} onClose={() => setSideChatOpen(false)} />
    </div>
  )
}
