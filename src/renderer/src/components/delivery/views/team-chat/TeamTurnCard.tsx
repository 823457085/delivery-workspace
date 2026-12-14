import React from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  RotateCcw,
  ShieldAlert,
  Terminal
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { TeamMarkdown } from './TeamMarkdown'
import {
  formatShortTime,
  formatTurnState,
  roleBadgeStyle,
  TEAM_CAPABILITY_LABELS
} from './team-chat-helpers'
import { extractTurnMarkdown, getTurnOutput } from './team-chat-stream'
import type { TeamAccessMode, TeamRun, TeamTurn } from './team-chat-types'

export function TeamTurnCard({
  roomId,
  turn,
  run,
  accessMode,
  collapsed,
  copied,
  hasFollowUpItems,
  onToggleCollapse,
  onCopy,
  onInspectRun,
  onRoomAction
}: {
  roomId: string
  turn: TeamTurn
  run?: TeamRun
  accessMode: TeamAccessMode
  collapsed: boolean
  copied: boolean
  hasFollowUpItems: boolean
  onToggleCollapse: () => void
  onCopy: (markdown: string) => void
  onInspectRun: (runId: string) => void
  onRoomAction: (
    roomId: string,
    endpoint: 'action' | 'retry' | 'fallback' | 'delete',
    body?: Record<string, unknown>
  ) => void
}): React.JSX.Element | null {
  const rawState = run?.status || turn.status || turn.state || 'pending'
  const statusInfo = formatTurnState(rawState)
  const rawOutput = getTurnOutput(turn, run)
  const { markdown, hasRawReport } = extractTurnMarkdown(rawOutput)
  const errorText = turn.error || run?.error || ''
  const isFailed = rawState === 'failed' || rawState === 'interrupted'
  const badge = roleBadgeStyle(turn.member?.id)
  const provider = run?.provider || turn.executionBinding?.provider || turn.provider || ''
  const model = run?.model || turn.executionBinding?.model || turn.model || ''
  const capLabel = TEAM_CAPABILITY_LABELS[turn.member?.capability || ''] || ''

  if (!markdown && !errorText && !isFailed && hasFollowUpItems && rawState === 'completed') {
    return null
  }

  return (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border text-2xs font-semibold',
          badge.className
        )}
      >
        {badge.letter}
      </span>
      <div className="min-w-0 flex-1 rounded-xl border border-border bg-background px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-foreground">
              {turn.member?.name || '团队成员'}
            </span>
            {capLabel ? (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {capLabel}
              </span>
            ) : null}
            {provider || model ? (
              <span className="font-mono text-[10.5px] text-muted-foreground">
                {provider}
                {model ? ` · ${model}` : ''}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <DeliveryStatusPill label={statusInfo.label} tone={statusInfo.tone} />
            <span className="font-mono text-[10.5px] text-muted-foreground">
              {formatShortTime(run?.updatedAt || turn.updatedAt)}
            </span>
            <button
              type="button"
              onClick={onToggleCollapse}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title={collapsed ? '展开' : '收起'}
            >
              {collapsed ? (
                <ChevronDown className="size-3.5" />
              ) : (
                <ChevronUp className="size-3.5" />
              )}
            </button>
          </div>
        </div>

        {!collapsed ? (
          <div className="mt-2.5 flex flex-col gap-2.5">
            {markdown ? <TeamMarkdown source={markdown} /> : null}
            {!markdown && !errorText && ['running', 'queued'].includes(rawState) ? (
              <p className="text-2xs text-muted-foreground">
                正在执行分析与处理，你可以点击右侧「执行详情」查看实时工具调用...
              </p>
            ) : null}
            {errorText ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-2xs text-destructive">
                {errorText}
              </div>
            ) : null}

            {hasRawReport ? (
              <details className="rounded-md border border-border/60 bg-card/40 px-3 py-1.5 text-3xs">
                <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                  查看原始结构化报告
                </summary>
                <pre className="scrollbar-sleek mt-2 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
                  {rawOutput}
                </pre>
              </details>
            ) : null}

            {run?.changedFiles?.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <FileCode2 className="size-3.5 text-muted-foreground" />
                {run.changedFiles.slice(0, 6).map((f, idx) => {
                  const fp = typeof f === 'string' ? f : f?.path || ''
                  const st = typeof f === 'string' ? '' : f?.status || ''
                  return fp ? (
                    <span
                      key={`${fp}-${idx}`}
                      className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                    >
                      {fp}
                      {st ? ` (${st})` : ''}
                    </span>
                  ) : null
                })}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {markdown ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-3xs text-muted-foreground"
                  onClick={() => onCopy(markdown)}
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copied ? '已复制' : '复制'}
                </Button>
              ) : null}
              {run ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-3xs text-muted-foreground"
                  onClick={() => onInspectRun(run.id)}
                >
                  <Terminal className="size-3" />
                  查看执行过程
                </Button>
              ) : null}
              {isFailed && run ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-6 gap-1 px-2 text-3xs"
                    onClick={() =>
                      onRoomAction(roomId, 'fallback', {
                        turnId: turn.id,
                        runId: run.id,
                        accessMode
                      })
                    }
                  >
                    <ShieldAlert className="size-3" />
                    用备用模型继续
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 gap-1 px-2 text-3xs"
                    onClick={() =>
                      onRoomAction(roomId, 'retry', {
                        turnId: turn.id,
                        runId: run.id,
                        accessMode
                      })
                    }
                  >
                    <RotateCcw className="size-3" />
                    重试此成员
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
