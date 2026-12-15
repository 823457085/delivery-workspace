import React, { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Folder,
  LayoutGrid,
  LoaderCircle,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import {
  resolveDeliveryProjectForPath,
  useDeliveryProjectCatalog
} from '../delivery/lib/delivery-project-catalog'
import {
  patchTeamChatState,
  performTeamRoomAction,
  refreshTeamDashboard,
  renameTeamRoom,
  selectTeamRoom,
  startNewTeamRoom,
  useTeamChatState
} from '../delivery/lib/team-chat-store'
import { formatRoomStatus, formatShortTime } from '../delivery/views/team-chat/team-chat-helpers'
import { groupRoomsByProject } from '../delivery/views/team-chat/team-chat-stream'
import type { TeamRoomSummary } from '../delivery/views/team-chat/team-chat-types'
import { setWorkspaceMainSurface } from './t3-thread-state'
import { SidebarActionTooltip } from './SidebarActionTooltip'

const PINNED_STORAGE_KEY = 'delivery-workspace.team-pinned.v1'

function loadPinnedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(
      Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
    )
  } catch {
    return new Set()
  }
}

function savePinnedIds(ids: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify([...ids]))
  } catch {
    // ignore storage errors
  }
}

function statusDotClass(tone: ReturnType<typeof formatRoomStatus>['tone']): string {
  switch (tone) {
    case 'active':
      return 'bg-sky-500 animate-pulse'
    case 'warning':
      return 'bg-amber-500'
    case 'success':
      return 'bg-emerald-500'
    case 'danger':
      return 'bg-destructive'
    default:
      return 'bg-muted-foreground/40'
  }
}

export function LeftSidebarTeamPane(): React.JSX.Element {
  const store = useTeamChatState()
  const { projects: catalogProjects } = useDeliveryProjectCatalog()
  const [query, setQuery] = useState('')
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(loadPinnedIds)
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set())
  const [editingRoomId, setEditingRoomId] = useState('')
  const [titleDraft, setTitleDraft] = useState('')

  useEffect(() => {
    if (!store.loaded && !store.loading) {
      void refreshTeamDashboard()
    }
  }, [store.loaded, store.loading])

  const sections = useMemo(
    () =>
      groupRoomsByProject(store.rooms, pinnedIds, query, (workspacePath) => {
        const hit = resolveDeliveryProjectForPath(workspacePath, catalogProjects)
        return hit ? { key: hit.key, label: hit.name } : null
      }),
    [catalogProjects, pinnedIds, query, store.rooms]
  )

  const togglePin = (roomId: string): void => {
    setPinnedIds((prev) => {
      const next = new Set(prev)
      if (next.has(roomId)) {
        next.delete(roomId)
      } else {
        next.add(roomId)
      }
      savePinnedIds(next)
      return next
    })
  }

  const toggleSection = (sectionId: string): void => {
    setCollapsedSections((prev) => {
      const next = new Set(prev)
      if (next.has(sectionId)) {
        next.delete(sectionId)
      } else {
        next.add(sectionId)
      }
      return next
    })
  }

  const commitRename = async (room: TeamRoomSummary): Promise<void> => {
    const cleaned = titleDraft.trim()
    setEditingRoomId('')
    if (!cleaned || cleaned === room.title) {
      return
    }
    await renameTeamRoom(room, cleaned)
  }

  const members = store.config?.members ?? []
  const enabledCount = members.filter((m) => m.enabled).length

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-left-sidebar-team="">
      <div className="flex shrink-0 items-center gap-1 border-b border-worktree-sidebar-border/60 px-2 py-2">
        <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-worktree-sidebar-border/60 bg-worktree-sidebar-foreground/[0.04] px-2 transition-colors focus-within:border-foreground/25 focus-within:bg-background/60">
          <Search className="size-3.5 shrink-0 text-worktree-sidebar-foreground/45" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索群聊或项目..."
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-worktree-sidebar-foreground/45"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-0.5 text-worktree-sidebar-foreground/50 hover:text-foreground"
              aria-label="清空搜索"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          title="新建团队群聊"
          onClick={() => {
            useAppStore.getState().setActiveView('terminal')
            setWorkspaceMainSurface('team')
            startNewTeamRoom()
          }}
          className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-worktree-sidebar-border/70 bg-background/70 px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-background"
        >
          <Plus className="size-3" />
          <span>新建</span>
        </button>
        <SidebarActionTooltip label="刷新群聊列表" side="bottom">
          <button
            type="button"
            aria-label="刷新群聊列表"
            onClick={() => void refreshTeamDashboard(false)}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/15 hover:text-foreground"
          >
            {store.loading ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
          </button>
        </SidebarActionTooltip>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {store.loading && store.rooms.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" />
            正在加载团队群聊...
          </div>
        ) : sections.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-muted-foreground">
            {query ? '没有匹配的群聊' : '暂无群聊，点上方「新建」或右上角「+」发起协作'}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {sections.map((section) => {
              const isCollapsed = !query && !section.pinned && collapsedSections.has(section.id)
              return (
                <div key={section.id} className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => !section.pinned && toggleSection(section.id)}
                    title={section.path || section.label}
                    className="flex items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] font-semibold text-worktree-sidebar-foreground/65 hover:text-foreground"
                  >
                    {section.pinned ? (
                      <Pin className="size-3 shrink-0" />
                    ) : isCollapsed ? (
                      <ChevronRight className="size-3 shrink-0" />
                    ) : (
                      <ChevronDown className="size-3 shrink-0" />
                    )}
                    {!section.pinned ? <Folder className="size-3 shrink-0 opacity-70" /> : null}
                    <span className="min-w-0 flex-1 truncate">{section.label}</span>
                    <span className="font-mono text-[10px] opacity-60">{section.rooms.length}</span>
                  </button>

                  {!isCollapsed ? (
                    <div className="flex flex-col gap-0.5">
                      {section.rooms.map((room) => {
                        const selected = !store.creatingNew && room.id === store.selectedRoomId
                        const status = formatRoomStatus(room)
                        const isPinned = pinnedIds.has(room.id)
                        const isEditing = editingRoomId === room.id
                        return (
                          <div
                            key={room.id}
                            data-team-room-row={room.id}
                            className={cn(
                              'group relative flex items-start gap-2 rounded-lg px-2.5 py-2 transition-colors',
                              selected
                                ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                                : 'text-foreground/90 hover:bg-worktree-sidebar-foreground/[0.06]'
                            )}
                          >
                            <span
                              className={cn(
                                'mt-1.5 size-1.5 shrink-0 rounded-full',
                                statusDotClass(status.tone)
                              )}
                            />
                            {isEditing ? (
                              <input
                                autoFocus
                                value={titleDraft}
                                onChange={(e) => setTitleDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (isImeOwnedKeyboardEvent(e)) {
                                    return
                                  }
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    void commitRename(room)
                                  } else if (e.key === 'Escape') {
                                    setEditingRoomId('')
                                  }
                                }}
                                onBlur={() => void commitRename(room)}
                                className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  useAppStore.getState().setActiveView('terminal')
                                  setWorkspaceMainSurface('team')
                                  selectTeamRoom(room.id)
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation()
                                  setEditingRoomId(room.id)
                                  setTitleDraft(room.title)
                                }}
                                title={`${room.title}（双击重命名）`}
                                className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
                              >
                                <span className="line-clamp-2 text-[12.5px] font-medium leading-snug">
                                  {room.title}
                                </span>
                                <span className="flex items-center justify-between gap-2 text-[10.5px] text-worktree-sidebar-foreground/55">
                                  <span className="truncate">{status.label}</span>
                                  <span className="shrink-0 font-mono text-[10px]">
                                    {formatShortTime(room.updatedAt)}
                                  </span>
                                </span>
                              </button>
                            )}
                            {!isEditing ? (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                <SidebarActionTooltip label={isPinned ? '取消置顶' : '置顶群聊'}>
                                  <button
                                    type="button"
                                    aria-label={isPinned ? '取消置顶' : '置顶群聊'}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      togglePin(room.id)
                                    }}
                                    className={cn(
                                      'cursor-pointer rounded p-1 transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-foreground',
                                      isPinned ? 'text-foreground' : 'text-muted-foreground'
                                    )}
                                  >
                                    <Pin className="size-3" />
                                  </button>
                                </SidebarActionTooltip>
                                <SidebarActionTooltip label="删除群聊">
                                  <button
                                    type="button"
                                    aria-label="删除群聊"
                                    disabled={store.submittingAction}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void performTeamRoomAction(room.id, 'delete')
                                    }}
                                    className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-destructive disabled:opacity-40"
                                  >
                                    <Trash2 className="size-3" />
                                  </button>
                                </SidebarActionTooltip>
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-1 border-t border-worktree-sidebar-border/70 px-2 py-1.5">
        <button
          type="button"
          onClick={() => {
            useAppStore.getState().setActiveView('terminal')
            setWorkspaceMainSurface('team')
            patchTeamChatState({ initialMemberId: '', membersModalOpen: true })
          }}
          className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 text-[11px] text-worktree-sidebar-foreground/75 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <Users className="size-3.5 shrink-0" />
          <span className="truncate">岗位与模型</span>
          {members.length > 0 ? (
            <span className="shrink-0 rounded bg-worktree-sidebar-foreground/10 px-1 py-px font-mono text-[10px]">
              {enabledCount}/{members.length}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          title="打开交付工作台（指挥台 / 任务 / 部署 / 接口）"
          onClick={() => useAppStore.getState().openDeliveryPage()}
          className="flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <LayoutGrid className="size-3.5" />
          <span>交付台</span>
        </button>
      </div>
    </div>
  )
}
