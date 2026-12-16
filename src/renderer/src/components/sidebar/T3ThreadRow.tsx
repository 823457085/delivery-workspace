import React from 'react'
import {
  ArrowRightLeft,
  CheckCircle2,
  Folder,
  GitBranch,
  MessageSquare,
  Pin,
  PinOff,
  RotateCcw,
  Terminal
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import {
  AI_VAULT_AGENT_LABELS,
  type AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { DeliveryExternalCodexLock } from '../../../../shared/delivery/delivery-ipc-types'
import { formatRelativeTimeShort, type ThreadProjectMeta } from './t3-thread-state'
import { formatLiveElapsedCompact, type ThreadLiveStatus } from './t3-thread-live-state'
import { SidebarActionTooltip } from './SidebarActionTooltip'

export type T3ThreadRowProps = {
  session: AiVaultSession
  project: ThreadProjectMeta
  active: boolean
  liveStatus?: ThreadLiveStatus | null
  externalLock?: DeliveryExternalCodexLock | null
  nowMs?: number
  pinned: boolean
  settled: boolean
  compactProject?: boolean
  onOpenChat: (session: AiVaultSession) => void
  onOpenTerminal: (session: AiVaultSession) => void
  onTogglePin: (session: AiVaultSession) => void
  onToggleSettle: (session: AiVaultSession) => void
  onPortableHandoff: (session: AiVaultSession) => void
}

export const T3ThreadRow = React.memo(function T3ThreadRow({
  session,
  project,
  active,
  liveStatus = null,
  externalLock = null,
  nowMs = 0,
  pinned,
  settled,
  compactProject = false,
  onOpenChat,
  onOpenTerminal,
  onTogglePin,
  onToggleSettle,
  onPortableHandoff
}: T3ThreadRowProps): React.JSX.Element {
  const timeLabel = formatRelativeTimeShort(session.updatedAt || session.modifiedAt)
  const agentName = AI_VAULT_AGENT_LABELS[session.agent] ?? session.agent
  const category = liveStatus?.category ?? null
  const isWorking = category === 'working'
  const isAttention = category === 'attention'
  const isMonitoring = category === 'monitoring'
  const isUnread = category === 'unread'
  const isFailed = category === 'failed'
  const isExternalLocked = Boolean(externalLock) && !isWorking && !isAttention
  const elapsedLabel =
    isWorking && nowMs > 0 ? formatLiveElapsedCompact(liveStatus?.stateStartedAt, nowMs) : ''
  const branchOrMeta =
    session.branch || (session.messageCount > 0 ? `${session.messageCount} 条消息` : '')
  const isGeneralThread = project.key === 'scratch' || project.key === 'delivery-sessions'

  return (
    <div
      role="button"
      tabIndex={0}
      data-t3-thread-row={session.id}
      data-t3-live-category={category ?? undefined}
      data-current={active ? 'true' : undefined}
      onClick={() => onOpenChat(session)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpenChat(session)
        }
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col gap-1 rounded-lg px-2.5 py-2 text-left transition-[background-color,opacity] duration-150 ease-out outline-none focus-visible:ring-1 focus-visible:ring-ring',
        active
          ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
          : isAttention
            ? 'bg-agent-question/[0.08] hover:bg-agent-question/[0.12]'
            : isWorking
              ? 'bg-worktree-sidebar-foreground/[0.035] hover:bg-worktree-sidebar-foreground/[0.065]'
              : 'hover:bg-worktree-sidebar-foreground/[0.05]',
        settled && !active && !isWorking && !isAttention && 'opacity-75 hover:opacity-95'
      )}
    >
      {/* Row 1: Fixed height so hover actions never shift row height or squeeze project name */}
      <div className="relative flex h-5 min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {isWorking ? (
            <AgentWorkingSpinner size={9} className="shrink-0" />
          ) : isAttention ? (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 animate-pulse rounded-full bg-agent-question"
            />
          ) : isUnread ? (
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-status-success" />
          ) : isFailed ? (
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" />
          ) : isExternalLocked ? (
            <span
              aria-hidden="true"
              title={externalLock?.detail}
              className="size-1.5 shrink-0 animate-pulse rounded-full bg-amber-500"
            />
          ) : !compactProject ? (
            isGeneralThread ? (
              <MessageSquare
                aria-hidden="true"
                className="size-3 shrink-0 text-worktree-sidebar-foreground/45"
              />
            ) : (
              <Folder
                aria-hidden="true"
                className="size-3 shrink-0 text-worktree-sidebar-foreground/45"
              />
            )
          ) : null}

          {!compactProject ? (
            <span
              className={cn(
                'truncate text-2xs font-medium',
                isAttention
                  ? 'text-agent-question-text'
                  : isWorking
                    ? 'text-worktree-sidebar-foreground/80'
                    : 'text-worktree-sidebar-foreground/65'
              )}
            >
              {project.name}
            </span>
          ) : (
            <span
              className={cn(
                'truncate font-mono text-3xs',
                isAttention
                  ? 'font-medium text-agent-question-text'
                  : isWorking
                    ? 'font-medium text-worktree-sidebar-foreground/75'
                    : 'text-worktree-sidebar-foreground/55'
              )}
            >
              {agentName}
            </span>
          )}
          {pinned ? (
            <Pin className="size-2.5 shrink-0 text-worktree-sidebar-foreground/55" />
          ) : null}
        </div>

        <div className="flex shrink-0 items-center transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
          {isWorking ? (
            <span className="inline-flex items-center gap-1 font-mono text-3xs font-medium tabular-nums text-agent-working-text">
              <span>执行中</span>
              {elapsedLabel ? <span className="opacity-85">{elapsedLabel}</span> : null}
            </span>
          ) : isAttention ? (
            <span className="inline-flex items-center rounded-[5px] bg-agent-question/15 px-1.5 py-px text-3xs font-medium text-agent-question-text">
              {liveStatus?.dotState === 'waiting' ? '待回复' : '待确认'}
            </span>
          ) : isUnread ? (
            <span className="inline-flex items-center gap-1 font-mono text-3xs font-medium text-status-success">
              已完成
            </span>
          ) : isExternalLocked ? (
            <span
              title={externalLock?.detail}
              className="inline-flex items-center rounded-[5px] bg-amber-500/15 px-1.5 py-px text-3xs font-medium text-amber-600 dark:text-amber-400"
            >
              外部运行中
            </span>
          ) : isMonitoring ? (
            <span
              title="对话已结束，仍有后台命令运行中；可在会话底部「后台命令」中查看或停止"
              className="inline-flex items-center gap-1 rounded-[5px] bg-worktree-sidebar-foreground/10 px-1.5 py-px text-3xs font-medium text-worktree-sidebar-foreground/65"
            >
              <Terminal aria-hidden="true" className="size-2.5 shrink-0 opacity-75" />
              后台命令
            </span>
          ) : isFailed ? (
            <span className="inline-flex items-center font-mono text-3xs font-medium text-destructive">
              失败
            </span>
          ) : (
            <span className="font-mono text-3xs tabular-nums text-worktree-sidebar-foreground/45">
              {timeLabel}
            </span>
          )}
        </div>

        <div
          className={cn(
            'pointer-events-none absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-0.5 rounded-md border px-0.5 py-px opacity-0 shadow-[0_1px_3px_rgba(0,0,0,0.14)] transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100',
            active
              ? 'border-worktree-sidebar-border/80 bg-worktree-sidebar-accent'
              : 'border-worktree-sidebar-border/80 bg-worktree-sidebar'
          )}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <SidebarActionTooltip label={pinned ? '取消置顶' : '置顶会话'}>
            <button
              type="button"
              aria-label={pinned ? '取消置顶' : '置顶会话'}
              onClick={() => onTogglePin(session)}
              className={cn(
                'flex size-5 cursor-pointer items-center justify-center rounded-sm transition-[background-color,color,transform] duration-100 hover:bg-worktree-sidebar-foreground/18 hover:text-foreground active:scale-95',
                pinned ? 'text-foreground' : 'text-worktree-sidebar-foreground/65'
              )}
            >
              {pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
            </button>
          </SidebarActionTooltip>
          <SidebarActionTooltip label="换模型续聊">
            <button
              type="button"
              aria-label="换模型续聊"
              onClick={() => onPortableHandoff(session)}
              className="flex size-5 cursor-pointer items-center justify-center rounded-sm text-worktree-sidebar-foreground/65 transition-[background-color,color,transform] duration-100 hover:bg-worktree-sidebar-foreground/18 hover:text-foreground active:scale-95"
            >
              <ArrowRightLeft className="size-3" />
            </button>
          </SidebarActionTooltip>
          <SidebarActionTooltip label="在终端中恢复">
            <button
              type="button"
              aria-label="在终端中恢复"
              onClick={() => onOpenTerminal(session)}
              className="flex size-5 cursor-pointer items-center justify-center rounded-sm text-worktree-sidebar-foreground/65 transition-[background-color,color,transform] duration-100 hover:bg-worktree-sidebar-foreground/18 hover:text-foreground active:scale-95"
            >
              <Terminal className="size-3" />
            </button>
          </SidebarActionTooltip>
          <SidebarActionTooltip label={settled ? '移回活跃会话' : '归档会话'}>
            <button
              type="button"
              aria-label={settled ? '移回活跃会话' : '归档会话'}
              onClick={() => onToggleSettle(session)}
              className="flex size-5 cursor-pointer items-center justify-center rounded-sm text-worktree-sidebar-foreground/65 transition-[background-color,color,transform] duration-100 hover:bg-worktree-sidebar-foreground/18 hover:text-foreground active:scale-95"
            >
              {settled ? <RotateCcw className="size-3" /> : <CheckCircle2 className="size-3" />}
            </button>
          </SidebarActionTooltip>
        </div>
      </div>

      {/* Row 2: Clean bold thread title */}
      <div className="line-clamp-2 text-[12.5px] leading-[1.35] font-medium text-foreground">
        {session.title || '未命名会话'}
      </div>

      {/* Row 3: Live tool hint / branch / turn count on left; Provider icon + model on right */}
      <div className="flex min-w-0 items-center justify-between gap-2 pt-0.5">
        <div className="flex min-w-0 items-center gap-1 text-[10.5px] text-worktree-sidebar-foreground/55">
          {isWorking && liveStatus?.toolName ? (
            <span className="truncate font-mono text-agent-working-text/90">
              正在调用 {liveStatus.toolName}
            </span>
          ) : isExternalLocked && externalLock ? (
            <span
              title={externalLock.detail}
              className="truncate text-amber-600/90 dark:text-amber-400/90"
            >
              正由 {externalLock.holderLabel} 占用
            </span>
          ) : session.branch ? (
            <>
              <GitBranch className="size-3 shrink-0 opacity-70" />
              <span className="truncate font-mono">{session.branch}</span>
            </>
          ) : (
            <span className="truncate font-mono">{branchOrMeta || '本机对话'}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 text-[10px] text-worktree-sidebar-foreground/55">
          {session.model ? (
            <span className="max-w-[112px] truncate font-mono opacity-80">{session.model}</span>
          ) : null}
          <span title={agentName} className="inline-flex shrink-0 items-center">
            <AgentIcon agent={session.agent} size={13} />
          </span>
        </div>
      </div>
    </div>
  )
})
