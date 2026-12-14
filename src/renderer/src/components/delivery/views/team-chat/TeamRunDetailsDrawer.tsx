import React from 'react'
import { CheckCircle2, FileCode2, ListChecks, Terminal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { formatShortTime, formatTurnState } from './team-chat-helpers'
import type { TeamCollaborationTask, TeamRun } from './team-chat-types'

export function TeamRunDetailsDrawer({
  open,
  task,
  runs,
  focusedRunId,
  onSelectRun,
  onClose
}: {
  open: boolean
  task?: TeamCollaborationTask | null
  runs: TeamRun[]
  focusedRunId: string
  onSelectRun: (runId: string) => void
  onClose: () => void
}): React.JSX.Element | null {
  if (!open) {
    return null
  }

  const activeRun = runs.find((r) => r.id === focusedRunId) ?? runs.at(-1)
  const events = (activeRun?.events ?? []).filter(
    (e) => e.type !== 'session' && (e.message || e.toolName || e.command)
  )
  const changedFiles = activeRun?.changedFiles ?? []

  return (
    <aside className="flex w-[330px] shrink-0 flex-col border-l border-border bg-card/30">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <span className="text-2xs font-semibold text-foreground">执行详情与过程</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label="收起详情"
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
        {task?.plan ? (
          <section className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3">
            <div className="flex items-center gap-1.5 text-2xs font-semibold text-foreground">
              <ListChecks className="size-3.5 text-muted-foreground" />
              当前计划与门禁
            </div>
            {task.plan.reason ? (
              <p className="text-3xs leading-relaxed text-muted-foreground">{task.plan.reason}</p>
            ) : null}
            {task.plan.allowedPaths?.length ? (
              <div className="flex flex-wrap gap-1">
                {task.plan.allowedPaths.slice(0, 6).map((p) => (
                  <span
                    key={p}
                    className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                  >
                    {p}
                  </span>
                ))}
              </div>
            ) : null}
            {task.plan.acceptanceCriteria?.length ? (
              <ul className="flex flex-col gap-1 text-3xs text-foreground/90">
                {task.plan.acceptanceCriteria.slice(0, 6).map((c, idx) => (
                  <li key={c.id || idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {runs.length > 1 ? (
          <div className="flex flex-wrap gap-1">
            {runs.map((run, idx) => (
              <button
                key={run.id}
                type="button"
                onClick={() => onSelectRun(run.id)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  run.id === activeRun?.id
                    ? 'border-foreground/30 bg-accent text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                #{idx + 1} {run.provider || 'agent'}
              </button>
            ))}
          </div>
        ) : null}

        {activeRun ? (
          <>
            <section className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-3xs text-muted-foreground">
                  {activeRun.provider} {activeRun.model ? `· ${activeRun.model}` : ''}
                </span>
                <DeliveryStatusPill
                  label={formatTurnState(activeRun.status).label}
                  tone={formatTurnState(activeRun.status).tone}
                />
              </div>

              {changedFiles.length > 0 ? (
                <div className="flex flex-col gap-1 border-t border-border pt-2">
                  <div className="flex items-center gap-1.5 text-3xs font-medium text-muted-foreground">
                    <FileCode2 className="size-3" />
                    改动文件 ({changedFiles.length})
                  </div>
                  <div className="flex flex-col gap-1">
                    {changedFiles.slice(0, 12).map((f, idx) => {
                      const filePath = typeof f === 'string' ? f : f?.path || ''
                      const status = typeof f === 'string' ? '' : f?.status || ''
                      return filePath ? (
                        <div
                          key={`${filePath}-${idx}`}
                          className="truncate rounded bg-muted/50 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground"
                          title={filePath}
                        >
                          {status ? `[${status}] ` : ''}
                          {filePath}
                        </div>
                      ) : null
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-3xs font-semibold text-muted-foreground">
                <Terminal className="size-3.5" />
                工具调用与执行轨迹 ({events.length})
              </div>
              {events.length === 0 ? (
                <p className="text-3xs text-muted-foreground">暂无工具执行记录。</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {events.slice(-24).map((ev, idx) => (
                    <div
                      key={ev.id || idx}
                      className="rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-3xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                        <span className="font-mono font-medium">
                          {ev.toolName || ev.type || 'step'}
                        </span>
                        <span>{formatShortTime(ev.createdAt)}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-3 break-all font-mono text-[11px] text-foreground/90">
                        {ev.command || ev.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <p className="py-6 text-center text-2xs text-muted-foreground">
            本群聊暂无可查看的运行轨迹。
          </p>
        )}
      </div>
    </aside>
  )
}
