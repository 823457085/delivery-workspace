import React from 'react'
import { AtSign, HelpCircle, MessageSquareReply, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { TeamMarkdown } from './TeamMarkdown'
import { formatShortTime, roleBadgeStyle } from './team-chat-helpers'
import type { StreamChatItem } from './team-chat-stream'
import type { QuestionReplyTarget } from './team-chat-types'

export function TeamCollabMessageCard({
  item,
  selectedQuestion,
  onReplyQuestion,
  onMentionMember
}: {
  item: StreamChatItem
  selectedQuestion: boolean
  onReplyQuestion: (target: QuestionReplyTarget) => void
  onMentionMember?: (member: { id: string; name: string }) => void
}): React.JSX.Element {
  const isUser = item.message.role === 'user'
  const isQuestion = item.message.kind === 'question'
  const isPendingQuestion = isQuestion && item.questionState === 'pending'
  const badge = roleBadgeStyle(item.roleId)

  return (
    <div className="flex items-start gap-3">
      {isUser ? (
        <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-foreground">
          <User className="size-3.5" />
        </div>
      ) : (
        <span
          className={cn(
            'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border text-2xs font-semibold',
            isPendingQuestion
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-500'
              : badge.className
          )}
        >
          {isPendingQuestion ? <HelpCircle className="size-3.5" /> : badge.letter}
        </span>
      )}

      <div
        className={cn(
          'min-w-0 flex-1 rounded-xl border px-4 py-3',
          isUser
            ? 'border-border bg-card'
            : isPendingQuestion
              ? 'border-amber-500/40 bg-amber-500/[0.06]'
              : 'border-border bg-background',
          selectedQuestion && 'ring-1 ring-amber-500/70'
        )}
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-foreground">{item.authorName}</span>
            {isQuestion ? (
              <DeliveryStatusPill
                label={
                  item.questionState === 'pending'
                    ? '等待你确认'
                    : item.questionState === 'answered'
                      ? '已回复'
                      : '已结束'
                }
                tone={
                  item.questionState === 'pending'
                    ? 'warning'
                    : item.questionState === 'answered'
                      ? 'success'
                      : 'neutral'
                }
              />
            ) : null}
          </div>
          <span className="font-mono text-[10.5px] text-muted-foreground">
            {formatShortTime(item.message.createdAt)}
          </span>
        </div>

        {isUser ? (
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
            {item.message.text}
          </p>
        ) : (
          <TeamMarkdown source={item.message.text} />
        )}

        {isPendingQuestion ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-amber-500/20 pt-2.5">
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 px-3 text-2xs"
              onClick={() =>
                onReplyQuestion({
                  taskId: item.taskId,
                  questionId: item.message.id,
                  text: item.message.text,
                  memberName: item.authorName
                })
              }
            >
              <MessageSquareReply className="size-3.5" />
              {selectedQuestion ? '正在下方回复此问题' : '回复此问题'}
            </Button>
            <span className="text-3xs text-muted-foreground">
              点击后在下方输入框填写意见即可继续推进
            </span>
          </div>
        ) : !isUser && !item.message.hostGenerated && item.roleId && onMentionMember ? (
          <div className="mt-2 flex items-center gap-1 pt-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-3xs text-muted-foreground"
              onClick={() => onMentionMember({ id: item.roleId!, name: item.authorName })}
            >
              <AtSign className="size-3" />
              @Ta 追问
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
