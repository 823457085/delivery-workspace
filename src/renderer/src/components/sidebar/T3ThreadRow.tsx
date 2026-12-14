import React from 'react'
import {
  ArrowRightLeft,
  CheckCircle2,
  GitBranch,
  Pin,
  PinOff,
  RotateCcw,
  Terminal
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  AI_VAULT_AGENT_LABELS,
  type AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { formatRelativeTimeShort, type ThreadProjectMeta } from './t3-thread-state'

export type T3ThreadRowProps = {
  session: AiVaultSession
  project: ThreadProjectMeta
  active: boolean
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
  const branchOrMeta =
    session.branch || (session.messageCount > 0 ? `${session.messageCount} 条消息` : '')

  return (
    <div
      role="button"
      tabIndex={0}
      data-t3-thread-row={session.id}
      onClick={() => onOpenChat(session)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpenChat(session)
        }
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col gap-1 rounded-lg px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring',
        active
          ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
          : 'hover:bg-worktree-sidebar-foreground/[0.06]',
        settled && 'opacity-70 hover:opacity-100'
      )}
    >
      {/* Row 1: Project badge + name on left; time / hover quick actions on right */}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {!compactProject ? (
            <>
              <span className="inline-flex h-4 min-w-[18px] shrink-0 items-center justify-center rounded bg-worktree-sidebar-foreground/10 px-1 font-mono text-[9px] font-semibold tracking-tight text-worktree-sidebar-foreground/80">
                {project.badge}
              </span>
              <span className="truncate text-[11px] font-medium text-worktree-sidebar-foreground/65">
                {project.name}
              </span>
            </>
          ) : (
            <span className="truncate font-mono text-[10px] text-worktree-sidebar-foreground/55">
              {agentName}
            </span>
          )}
          {pinned ? (
            <Pin className="size-2.5 shrink-0 text-worktree-sidebar-foreground/55" />
          ) : null}
        </div>

        <div className="relative flex shrink-0 items-center">
          <span className="font-mono text-[10px] tabular-nums text-worktree-sidebar-foreground/45 group-hover:hidden">
            {timeLabel}
          </span>
          <div
            className="hidden items-center gap-0.5 group-hover:flex"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              title={pinned ? '取消置顶' : '置顶会话'}
              onClick={() => onTogglePin(session)}
              className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
            >
              {pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
            </button>
            <button
              type="button"
              title="换模型续聊（T3 便携交接）"
              onClick={() => onPortableHandoff(session)}
              className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
            >
              <ArrowRightLeft className="size-3" />
            </button>
            <button
              type="button"
              title="在终端中恢复"
              onClick={() => onOpenTerminal(session)}
              className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
            >
              <Terminal className="size-3" />
            </button>
            <button
              type="button"
              title={settled ? '重新打开（移回活跃）' : '归档会话（Settle）'}
              onClick={() => onToggleSettle(session)}
              className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
            >
              {settled ? <RotateCcw className="size-3" /> : <CheckCircle2 className="size-3" />}
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Clean bold thread title */}
      <div className="line-clamp-2 text-[12.5px] leading-[1.35] font-medium text-foreground">
        {session.title || '未命名会话'}
      </div>

      {/* Row 3: Branch / turn count on left; Provider icon + model on right */}
      <div className="flex min-w-0 items-center justify-between gap-2 pt-0.5">
        <div className="flex min-w-0 items-center gap-1 text-[10.5px] text-worktree-sidebar-foreground/55">
          {session.branch ? (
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
            <span className="max-w-[92px] truncate font-mono opacity-80">{session.model}</span>
          ) : null}
          <span title={agentName} className="inline-flex shrink-0 items-center">
            <AgentIcon agent={session.agent} size={13} />
          </span>
        </div>
      </div>
    </div>
  )
})
