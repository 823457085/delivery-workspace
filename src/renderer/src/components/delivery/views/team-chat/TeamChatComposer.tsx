import React, { useEffect, useMemo, useState } from 'react'
import { MessageSquareReply, Send, Shield, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { roleBadgeStyle } from './team-chat-helpers'
import { TeamMentionPopover, TeamSquadPicker } from './TeamComposerMenus'
import type { QuestionReplyTarget, TeamAccessMode, TeamMember } from './team-chat-types'

type MentionTrigger = {
  start: number
  end: number
  query: string
}

function detectMentionTrigger(text: string, cursor: number): MentionTrigger | null {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before)
  if (!match) {
    return null
  }
  const query = match[1] ?? ''
  return { start: before.length - query.length - 1, end: cursor, query }
}

export function TeamChatComposer({
  textareaRef,
  value,
  sending,
  submittingAction,
  roomIsActive,
  recipientIds,
  accessMode,
  enabledMembers,
  questionTarget,
  onChange,
  onRecipientIdsChange,
  onAccessModeChange,
  onCancelQuestion,
  onStopRoom,
  onSend
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  value: string
  sending: boolean
  submittingAction?: boolean
  roomIsActive?: boolean
  recipientIds: string[]
  accessMode: TeamAccessMode
  enabledMembers: TeamMember[]
  questionTarget: QuestionReplyTarget | null
  onChange: (next: string) => void
  onRecipientIdsChange: (next: string[]) => void
  onAccessModeChange: (next: TeamAccessMode) => void
  onCancelQuestion: () => void
  onStopRoom?: () => void
  onSend: () => void
}): React.JSX.Element {
  const [mentionTrigger, setMentionTrigger] = useState<MentionTrigger | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)

  useEffect(() => {
    if (!value) {
      setMentionTrigger(null)
      setMentionIndex(0)
    }
  }, [value])

  const mentionCandidates = useMemo(() => {
    if (!mentionTrigger) {
      return []
    }
    const q = mentionTrigger.query.trim().toLowerCase()
    if (!q) {
      return enabledMembers
    }
    return enabledMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.binding?.model || '').toLowerCase().includes(q)
    )
  }, [enabledMembers, mentionTrigger])

  const selectedMembers = useMemo(
    () => enabledMembers.filter((m) => recipientIds.includes(m.id)),
    [enabledMembers, recipientIds]
  )

  const insertMention = (member: TeamMember): void => {
    if (!mentionTrigger) {
      return
    }
    const prefix = value.slice(0, mentionTrigger.start)
    const suffix = value.slice(mentionTrigger.end)
    const inserted = `@${member.name} `
    onChange(`${prefix}${inserted}${suffix}`)
    if (!recipientIds.includes(member.id)) {
      onRecipientIdsChange([...recipientIds, member.id])
    }
    setMentionTrigger(null)
    setMentionIndex(0)
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (el) {
        const pos = prefix.length + inserted.length
        el.focus()
        el.setSelectionRange(pos, pos)
      }
    })
  }

  const updateMentionFromTarget = (nextText: string, selectionStart: number): void => {
    setMentionTrigger(detectMentionTrigger(nextText, selectionStart))
    setMentionIndex(0)
  }

  return (
    <div className="border-t border-border bg-card/40 px-4 py-3">
      <div className="relative mx-auto flex max-w-4xl flex-col gap-2">
        {questionTarget ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-2xs">
            <div className="flex min-w-0 items-center gap-1.5">
              <MessageSquareReply className="size-3.5 shrink-0 text-amber-500" />
              <span className="shrink-0 font-medium text-amber-500">
                回复 {questionTarget.memberName}：
              </span>
              <span className="truncate text-foreground/90">{questionTarget.text}</span>
            </div>
            <button
              type="button"
              onClick={onCancelQuestion}
              className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
              title="取消回复"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        {mentionTrigger ? (
          <TeamMentionPopover
            candidates={mentionCandidates}
            activeIndex={mentionIndex}
            onSelect={insertMention}
          />
        ) : null}

        <div className="rounded-xl border border-border bg-background p-2.5 focus-within:border-foreground/30">
          {!questionTarget && selectedMembers.length > 0 ? (
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5 border-b border-border/50 pb-2">
              <span className="text-[10.5px] text-muted-foreground">本轮指定小队：</span>
              {selectedMembers.map((m) => {
                const badge = roleBadgeStyle(m.id)
                return (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-card py-0.5 pl-1 pr-1.5 text-[11px] text-foreground"
                  >
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-full border text-[9px] font-semibold',
                        badge.className
                      )}
                    >
                      {badge.letter}
                    </span>
                    <span>{m.name}</span>
                    <button
                      type="button"
                      onClick={() => onRecipientIdsChange(recipientIds.filter((id) => id !== m.id))}
                      className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                      title={`移出 ${m.name}`}
                    >
                      <X className="size-2.5" />
                    </button>
                  </span>
                )
              })}
              <button
                type="button"
                onClick={() => onRecipientIdsChange([])}
                className="text-[10.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                切回全员自动协调
              </button>
            </div>
          ) : null}

          <Textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => {
              const next = e.target.value
              onChange(next)
              updateMentionFromTarget(next, e.target.selectionStart ?? next.length)
            }}
            onClick={(e) => {
              const target = e.currentTarget
              updateMentionFromTarget(target.value, target.selectionStart ?? target.value.length)
            }}
            onKeyDown={(e) => {
              if (isImeOwnedKeyboardEvent(e)) {
                return
              }
              if (mentionTrigger && mentionCandidates.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setMentionIndex((i) => (i + 1) % mentionCandidates.length)
                  return
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setMentionIndex(
                    (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length
                  )
                  return
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault()
                  const chosen = mentionCandidates[mentionIndex % mentionCandidates.length]
                  if (chosen) {
                    insertMention(chosen)
                  }
                  return
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setMentionTrigger(null)
                  return
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                setMentionTrigger(null)
                onSend()
              }
            }}
            placeholder={
              questionTarget
                ? `输入对「${questionTarget.memberName}」的回复（Enter 发送，Shift+Enter 换行）...`
                : selectedMembers.length > 0
                  ? `向 ${selectedMembers.map((m) => m.name).join('、')} 下达任务，支持 @ 继续点名...`
                  : roomIsActive
                    ? '输入补充说明、追问进度或 @成员 点名（Enter 发送，Shift+Enter 换行）...'
                    : '给团队安排工作，输入 @ 可点名指定小队（Enter 发送，Shift+Enter 换行）...'
            }
            rows={2}
            className="min-h-[52px] resize-none border-0 bg-transparent p-1 text-[13px] shadow-none focus-visible:ring-0 md:text-[13px] dark:bg-transparent"
          />

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!questionTarget ? (
                <TeamSquadPicker
                  enabledMembers={enabledMembers}
                  recipientIds={recipientIds}
                  onChange={onRecipientIdsChange}
                />
              ) : null}

              <T3Select
                value={accessMode}
                onValueChange={(v) => onAccessModeChange(v as TeamAccessMode)}
                ariaLabel="访问权限"
                variant="ghost"
                searchable={false}
                icon={<Shield className="size-3.5" />}
                options={[
                  { value: 'full', label: '完全访问', description: '可读写工作区及运行命令' },
                  {
                    value: 'workspace',
                    label: '仅工作区访问',
                    description: '仅限当前绑定目录内操作'
                  }
                ]}
                contentClassName="w-[210px]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {roomIsActive && onStopRoom ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-2xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={submittingAction}
                  onClick={onStopRoom}
                  title="停止当前执行中的任务"
                >
                  <Square className="size-3" />
                  停止
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1.5 px-3 text-2xs"
                disabled={!value.trim() || sending}
                onClick={() => {
                  setMentionTrigger(null)
                  onSend()
                }}
              >
                <Send className="size-3.5" />
                {sending ? '发送中...' : questionTarget ? '提交回复' : '发送'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
