import React from 'react'
import { MessageSquareReply, Send, Shield, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import type { QuestionReplyTarget, TeamAccessMode, TeamMember } from './team-chat-types'

export function TeamChatComposer({
  textareaRef,
  value,
  sending,
  recipientId,
  accessMode,
  enabledMembers,
  questionTarget,
  onChange,
  onRecipientChange,
  onAccessModeChange,
  onCancelQuestion,
  onSend
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  value: string
  sending: boolean
  recipientId: string
  accessMode: TeamAccessMode
  enabledMembers: TeamMember[]
  questionTarget: QuestionReplyTarget | null
  onChange: (next: string) => void
  onRecipientChange: (next: string) => void
  onAccessModeChange: (next: TeamAccessMode) => void
  onCancelQuestion: () => void
  onSend: () => void
}): React.JSX.Element {
  return (
    <div className="border-t border-border bg-card/40 px-4 py-3">
      <div className="mx-auto flex max-w-4xl flex-col gap-2">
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

        <div className="rounded-xl border border-border bg-background p-2.5 focus-within:border-foreground/30">
          <Textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) {
                return
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                onSend()
              }
            }}
            placeholder={
              questionTarget
                ? `输入对「${questionTarget.memberName}」的回复（Enter 发送，Shift+Enter 换行）...`
                : '给团队安排工作，或追问当前进展（Enter 发送，Shift+Enter 换行）...'
            }
            rows={2}
            className="min-h-[52px] resize-none border-0 bg-transparent p-1 text-[13px] shadow-none focus-visible:ring-0"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!questionTarget ? (
                <T3Select
                  value={recipientId}
                  onValueChange={onRecipientChange}
                  ariaLabel="接收成员"
                  variant="ghost"
                  searchable={false}
                  icon={<Users className="size-3.5" />}
                  options={[
                    { value: 'all', label: '发给全体成员', description: '按架构自动协调岗位' },
                    ...enabledMembers.map((m) => ({
                      value: m.id,
                      label: `只发给 ${m.name}`,
                      description: m.binding?.model || undefined
                    }))
                  ]}
                  contentClassName="w-[220px]"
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

            <div className="flex items-center gap-2">
              <span className="hidden text-[10.5px] text-muted-foreground sm:inline">
                Enter 发送 · Shift+Enter 换行
              </span>
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1.5 px-3 text-2xs"
                disabled={!value.trim() || sending}
                onClick={onSend}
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
