import React, { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Folder,
  Pin,
  Plus,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { formatRoomStatus, formatShortTime } from './team-chat-helpers'
import { groupRoomsByProject } from './team-chat-stream'
import type { TeamMember, TeamRoomSummary } from './team-chat-types'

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
    // Ignore storage quota issues.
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

export function TeamRoomSidebar({
  rooms,
  members,
  selectedRoomId,
  creatingNew,
  submittingAction,
  onSelectRoom,
  onCreateNew,
  onRenameRoom,
  onDeleteRoom,
  onOpenMembers
}: {
  rooms: TeamRoomSummary[]
  members: TeamMember[]
  selectedRoomId: string
  creatingNew: boolean
  submittingAction?: boolean
  onSelectRoom: (roomId: string) => void
  onCreateNew: () => void
  onRenameRoom: (room: TeamRoomSummary, nextTitle: string) => Promise<void>
  onDeleteRoom: (roomId: string) => void
  onOpenMembers: () => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(loadPinnedIds)
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set())
  const [editingRoomId, setEditingRoomId] = useState('')
  const [titleDraft, setTitleDraft] = useState('')

  const sections = useMemo(
    () => groupRoomsByProject(rooms, pinnedIds, query),
    [pinnedIds, query, rooms]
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
    await onRenameRoom(room, cleaned)
  }

  const enabledCount = members.filter((m) => m.enabled).length

  return (
    <aside className="flex w-[276px] shrink-0 flex-col border-r border-border bg-card/30">
      <div className="flex items-center gap-1.5 border-b border-border p-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索群聊或项目..."
            className="h-7 w-full rounded-md border border-input bg-transparent pl-7 pr-6 text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="清空搜索"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
        <Button
          type="button"
          size="sm"
          className="h-7 shrink-0 gap-1 px-2.5 text-2xs"
          onClick={onCreateNew}
        >
          <Plus className="size-3.5" />
          新建
        </Button>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {sections.length === 0 ? (
          <div className="px-3 py-8 text-center text-2xs text-muted-foreground">
            {query ? '没有匹配的群聊' : '暂无群聊，点击右上角「新建」发起团队协作'}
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
                    className="flex items-center gap-1.5 rounded px-1.5 py-1 text-left text-3xs font-medium text-muted-foreground hover:text-foreground"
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
                        const selected = !creatingNew && room.id === selectedRoomId
                        const status = formatRoomStatus(room)
                        const isPinned = pinnedIds.has(room.id)
                        const isEditing = editingRoomId === room.id
                        return (
                          <div
                            key={room.id}
                            className={cn(
                              'group relative flex items-start gap-2 rounded-lg px-2.5 py-2 transition-colors',
                              selected
                                ? 'bg-accent text-foreground'
                                : 'text-foreground/90 hover:bg-accent/45'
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
                                className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-2xs text-foreground focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectRoom(room.id)}
                                onDoubleClick={(e) => {
                                  e.stopPropagation()
                                  setEditingRoomId(room.id)
                                  setTitleDraft(room.title)
                                }}
                                title={`${room.title}（双击可重命名）`}
                                className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
                              >
                                <span className="line-clamp-2 text-[12.5px] font-medium leading-snug">
                                  {room.title}
                                </span>
                                <span className="flex items-center justify-between gap-2 text-3xs text-muted-foreground">
                                  <span className="truncate">{status.label}</span>
                                  <span className="shrink-0 font-mono text-[10px]">
                                    {formatShortTime(room.updatedAt)}
                                  </span>
                                </span>
                              </button>
                            )}
                            {!isEditing ? (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    togglePin(room.id)
                                  }}
                                  title={isPinned ? '取消置顶' : '置顶群聊'}
                                  className={cn(
                                    'rounded p-1 hover:bg-background/80',
                                    isPinned ? 'text-foreground' : 'text-muted-foreground'
                                  )}
                                >
                                  <Pin className="size-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={submittingAction}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onDeleteRoom(room.id)
                                  }}
                                  title="删除群聊"
                                  className="rounded p-1 text-muted-foreground hover:bg-background/80 hover:text-destructive disabled:opacity-40"
                                >
                                  <Trash2 className="size-3" />
                                </button>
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

      <div className="border-t border-border p-2">
        <button
          type="button"
          onClick={onOpenMembers}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-2xs text-foreground transition-colors hover:bg-accent/60"
        >
          <Users className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 font-medium">团队岗位与模型</span>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {enabledCount}/{members.length} 启用
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </div>
    </aside>
  )
}
