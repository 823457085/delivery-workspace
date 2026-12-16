import React, { useState } from 'react'
import { ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { DeliveryExternalCodexLock } from '../../../../shared/delivery/delivery-ipc-types'
import {
  toggleT3ThreadPinned,
  toggleT3ThreadSettled,
  type ThreadLayoutMode,
  type ThreadProjectMeta
} from './t3-thread-state'
import {
  formatLiveElapsedCompact,
  type ActiveRunningPaneItem,
  type ThreadLiveStatus
} from './t3-thread-live-state'
import { T3ThreadRow } from './T3ThreadRow'

export type EnrichedThreadEntry = {
  session: AiVaultSession
  project: ThreadProjectMeta
}

export type GroupedThreadBucket = {
  project: ThreadProjectMeta
  items: EnrichedThreadEntry[]
}

export function T3ThreadFeed({
  loading,
  totalSessions,
  filteredCount,
  layoutMode,
  runningItems,
  focusedPaneKey,
  nowMs,
  pinnedList,
  activeList,
  groupedActive,
  settledList,
  visibleCount,
  settledExpanded,
  collapsedProjects,
  getLiveStatus,
  getExternalLock,
  isSessionActive,
  onSelectRunningItem,
  onShowMore,
  onToggleSettledExpanded,
  onToggleProjectGroup,
  onOpenChat,
  onOpenTerminal,
  onPortableHandoff
}: {
  loading: boolean
  totalSessions: number
  filteredCount: number
  layoutMode: ThreadLayoutMode
  runningItems: readonly ActiveRunningPaneItem[]
  focusedPaneKey: string | null
  nowMs: number
  pinnedList: readonly EnrichedThreadEntry[]
  activeList: readonly EnrichedThreadEntry[]
  groupedActive: readonly GroupedThreadBucket[]
  settledList: readonly EnrichedThreadEntry[]
  visibleCount: number
  settledExpanded: boolean
  collapsedProjects: ReadonlySet<string>
  getLiveStatus: (session: AiVaultSession) => ThreadLiveStatus | null
  getExternalLock?: (session: AiVaultSession) => DeliveryExternalCodexLock | null
  isSessionActive: (session: AiVaultSession) => boolean
  onSelectRunningItem: (item: ActiveRunningPaneItem) => void
  onShowMore: () => void
  onToggleSettledExpanded: () => void
  onToggleProjectGroup: (key: string) => void
  onOpenChat: (session: AiVaultSession) => void
  onOpenTerminal: (session: AiVaultSession) => void
  onPortableHandoff: (session: AiVaultSession) => void
}): React.JSX.Element {
  const [groupLimits, setGroupLimits] = useState<Record<string, number>>({})

  // Avoid rendering a duplicate top strip when the sole running session is already visible at the top of the feed.
  const topVisibleSessionIds = new Set<string>()
  for (const entry of pinnedList.slice(0, 3)) {
    topVisibleSessionIds.add(entry.session.id)
  }
  if (layoutMode === 'timeline') {
    for (const entry of activeList.slice(0, Math.min(3, visibleCount))) {
      topVisibleSessionIds.add(entry.session.id)
    }
  } else {
    for (const bucket of groupedActive) {
      if (topVisibleSessionIds.size >= 3) {
        break
      }
      if (collapsedProjects.has(bucket.project.key)) {
        continue
      }
      for (const entry of bucket.items.slice(0, 3)) {
        topVisibleSessionIds.add(entry.session.id)
        if (topVisibleSessionIds.size >= 3) {
          break
        }
      }
    }
  }
  const showRunningStrip =
    runningItems.length > 1 ||
    (runningItems.length === 1 &&
      (!runningItems[0]?.matchedSession ||
        !topVisibleSessionIds.has(runningItems[0].matchedSession.id)))

  return (
    <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
      {showRunningStrip ? (
        <div
          data-t3-running-strip=""
          className="mb-2 flex flex-col gap-0.5 border-b border-worktree-sidebar-border/60 pb-2"
        >
          <div className="px-2 py-0.5 text-3xs font-semibold tracking-wider text-worktree-sidebar-foreground/50">
            正在执行 · {runningItems.length}
          </div>
          {runningItems.map((item) => {
            const isAttention = item.category === 'attention'
            const isFocused = focusedPaneKey === item.paneKey
            const elapsed = !isAttention ? formatLiveElapsedCompact(item.stateStartedAt, nowMs) : ''
            return (
              <button
                key={item.paneKey}
                type="button"
                onClick={() => onSelectRunningItem(item)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left transition-colors',
                  isFocused
                    ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                    : 'hover:bg-worktree-sidebar-foreground/[0.06]'
                )}
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  {isAttention ? (
                    <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-agent-question" />
                  ) : (
                    <AgentWorkingSpinner size={8} className="shrink-0" />
                  )}
                  <span className="truncate text-[11.5px] font-medium text-foreground">
                    {item.title}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 font-mono text-3xs tabular-nums',
                    isAttention ? 'font-medium text-agent-question-text' : 'text-agent-working-text'
                  )}
                >
                  {isAttention
                    ? item.dotState === 'waiting'
                      ? '待回复'
                      : '待确认'
                    : elapsed || '执行中'}
                </span>
              </button>
            )
          })}
        </div>
      ) : null}

      {loading && totalSessions === 0 ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" />
          正在同步本地与工作台会话...
        </div>
      ) : filteredCount === 0 ? (
        <div className="px-3 py-8 text-center text-xs text-muted-foreground">
          没有匹配的会话，点右上角 + 可快速发起单聊或群聊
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
                  active={isSessionActive(session)}
                  liveStatus={getLiveStatus(session)}
                  externalLock={getExternalLock?.(session) ?? null}
                  nowMs={nowMs}
                  pinned
                  settled={false}
                  onOpenChat={onOpenChat}
                  onOpenTerminal={onOpenTerminal}
                  onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                  onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                  onPortableHandoff={onPortableHandoff}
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
                  active={isSessionActive(session)}
                  liveStatus={getLiveStatus(session)}
                  externalLock={getExternalLock?.(session) ?? null}
                  nowMs={nowMs}
                  pinned={false}
                  settled={false}
                  onOpenChat={onOpenChat}
                  onOpenTerminal={onOpenTerminal}
                  onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                  onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                  onPortableHandoff={onPortableHandoff}
                />
              ))}
              {activeList.length > visibleCount ? (
                <button
                  type="button"
                  onClick={onShowMore}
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
                let groupWorking = 0
                let groupAttention = 0
                for (const entry of items) {
                  const cat = getLiveStatus(entry.session)?.category
                  if (cat === 'working') {
                    groupWorking += 1
                  } else if (cat === 'attention') {
                    groupAttention += 1
                  }
                }
                return (
                  <div key={project.key} className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleProjectGroup(project.key)}
                      className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] font-semibold text-worktree-sidebar-foreground/75 hover:bg-worktree-sidebar-foreground/8"
                    >
                      {collapsed ? (
                        <ChevronRight className="size-3 shrink-0" />
                      ) : (
                        <ChevronDown className="size-3 shrink-0" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{project.name}</span>
                      {groupAttention > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-agent-question/15 px-1.5 py-px font-mono text-3xs font-medium text-agent-question-text">
                          <span className="size-1.5 animate-pulse rounded-full bg-agent-question" />
                          {groupAttention}
                        </span>
                      ) : null}
                      {collapsed && groupWorking > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-3xs font-medium text-agent-working-text">
                          <AgentWorkingSpinner size={8} />
                          {groupWorking}
                        </span>
                      ) : null}
                      <span className="font-mono text-3xs opacity-55">{items.length}</span>
                    </button>
                    {!collapsed ? (
                      <>
                        {items.slice(0, groupLimits[project.key] ?? 25).map(({ session }) => (
                          <T3ThreadRow
                            key={session.id}
                            session={session}
                            project={project}
                            active={isSessionActive(session)}
                            liveStatus={getLiveStatus(session)}
                            externalLock={getExternalLock?.(session) ?? null}
                            nowMs={nowMs}
                            pinned={false}
                            settled={false}
                            compactProject
                            onOpenChat={onOpenChat}
                            onOpenTerminal={onOpenTerminal}
                            onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                            onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                            onPortableHandoff={onPortableHandoff}
                          />
                        ))}
                        {items.length > (groupLimits[project.key] ?? 25) ? (
                          <button
                            type="button"
                            onClick={() =>
                              setGroupLimits((prev) => ({
                                ...prev,
                                [project.key]: (prev[project.key] ?? 25) + 40
                              }))
                            }
                            className="rounded-md py-1 text-center text-[10.5px] text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
                          >
                            展开更多（剩余 {items.length - (groupLimits[project.key] ?? 25)} 条）
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}

          {/* T3 Code's signature Settled collapsible shelf */}
          <div className="mt-1 border-t border-worktree-sidebar-border/60 pt-1.5">
            <button
              type="button"
              onClick={onToggleSettledExpanded}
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
                    active={isSessionActive(session)}
                    liveStatus={getLiveStatus(session)}
                    externalLock={getExternalLock?.(session) ?? null}
                    nowMs={nowMs}
                    pinned={false}
                    settled
                    onOpenChat={onOpenChat}
                    onOpenTerminal={onOpenTerminal}
                    onTogglePin={(s) => toggleT3ThreadPinned(s.id)}
                    onToggleSettle={(s) => toggleT3ThreadSettled(s.id, s.title)}
                    onPortableHandoff={onPortableHandoff}
                  />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
