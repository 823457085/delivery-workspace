import React, { useEffect, useRef, useState } from 'react'
import { AtSign, Users } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { roleBadgeStyle } from './team-chat-helpers'
import type { TeamMember } from './team-chat-types'

const SQUAD_PRESETS: { id: string; label: string; memberIds: string[] }[] = [
  { id: 'all', label: '全员自动协调', memberIds: [] },
  { id: 'fe-review', label: '前端 + 审查', memberIds: ['frontend', 'reviewer'] },
  { id: 'be-review', label: '后端 + 审查', memberIds: ['engineer', 'reviewer'] },
  { id: 'review-only', label: '仅代码审查', memberIds: ['reviewer'] }
]

export function TeamMentionPopover({
  candidates,
  activeIndex,
  onSelect
}: {
  candidates: TeamMember[]
  activeIndex: number
  onSelect: (member: TeamMember) => void
}): React.JSX.Element | null {
  if (candidates.length === 0) {
    return null
  }
  return (
    <div
      role="listbox"
      aria-label="选择要 @ 的团队成员"
      className="absolute bottom-full left-0 z-30 mb-1.5 w-72 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-xl"
    >
      <div className="px-2 py-1 text-[10px] font-medium text-muted-foreground">
        点名成员直接参与（↑↓ 选择，Enter 确认）
      </div>
      <div className="max-h-56 overflow-y-auto scrollbar-sleek">
        {candidates.map((member, idx) => {
          const badge = roleBadgeStyle(member.id)
          const active = idx === activeIndex % candidates.length
          return (
            <button
              key={member.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                onSelect(member)
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
                active ? 'bg-accent text-foreground' : 'hover:bg-accent/50'
              )}
            >
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded border text-[10px] font-semibold',
                  badge.className
                )}
              >
                {badge.letter}
              </span>
              <span className="min-w-0 flex-1 truncate text-2xs font-medium">{member.name}</span>
              <span className="max-w-[115px] truncate font-mono text-[10px] text-muted-foreground">
                {member.binding?.model || 'default'}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function TeamSquadPicker({
  enabledMembers,
  recipientIds,
  onChange
}: {
  enabledMembers: TeamMember[]
  recipientIds: string[]
  onChange: (next: string[]) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    const handlePointerDown = (event: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    return () => window.removeEventListener('mousedown', handlePointerDown)
  }, [open])

  const selected = enabledMembers.filter((m) => recipientIds.includes(m.id))

  const toggleMember = (memberId: string): void => {
    onChange(
      recipientIds.includes(memberId)
        ? recipientIds.filter((id) => id !== memberId)
        : [...recipientIds, memberId]
    )
  }

  const applySquad = (ids: string[]): void => {
    onChange(ids.length === 0 ? [] : ids.filter((id) => enabledMembers.some((m) => m.id === id)))
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-3xs font-medium transition-colors',
          selected.length > 0
            ? 'bg-accent text-foreground'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        )}
        title="选择全体自动协调，或自由勾选 1~N 名成员组成轻量小队"
      >
        {selected.length > 0 ? <AtSign className="size-3.5" /> : <Users className="size-3.5" />}
        <span>
          {selected.length === 0
            ? '全员自动协调'
            : selected.length === 1
              ? `指定 · ${selected[0].name}`
              : `指定小队 · ${selected.length} 人`}
        </span>
      </button>

      {open ? (
        <div className="absolute bottom-full left-0 z-30 mb-1.5 w-64 rounded-xl border border-border bg-popover p-2 shadow-xl">
          <div className="mb-1.5 px-1 text-[10px] font-medium text-muted-foreground">快捷编组</div>
          <div className="mb-2 flex flex-wrap gap-1">
            {SQUAD_PRESETS.map((preset) => {
              const isMatch =
                preset.memberIds.length === recipientIds.length &&
                preset.memberIds.every((id) => recipientIds.includes(id))
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applySquad(preset.memberIds)}
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-[10.5px] transition-colors',
                    isMatch
                      ? 'border-foreground/30 bg-accent font-medium text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  )}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="mb-1 border-t border-border/60 px-1 pt-1.5 text-[10px] font-medium text-muted-foreground">
            按序勾选成员（留空=全员自动协调）
          </div>
          <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto scrollbar-sleek">
            {enabledMembers.map((m) => {
              const checked = recipientIds.includes(m.id)
              const badge = roleBadgeStyle(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMember(m.id)}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-1.5 py-1 text-left text-2xs transition-colors',
                    checked ? 'bg-accent text-foreground' : 'hover:bg-accent/45'
                  )}
                >
                  <span
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded border text-[9px] font-semibold',
                      badge.className
                    )}
                  >
                    {badge.letter}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <span className="max-w-[92px] truncate font-mono text-[9.5px] text-muted-foreground">
                    {m.binding?.model || ''}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
