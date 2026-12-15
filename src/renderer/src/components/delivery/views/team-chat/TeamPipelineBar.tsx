import React, { useMemo } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  LoaderCircle,
  Terminal
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { roleBadgeStyle, TEAM_ROLE_LABELS } from './team-chat-helpers'
import { TEAM_STAGE_LABELS } from './team-chat-model-presets'
import type { TeamCollaborationTask, TeamRun, TeamTurn } from './team-chat-types'

type PipelineStep = {
  id: string
  roleId: string
  label: string
  stageLabel?: string
  status: string
  runId?: string
  model?: string
}

function StepIcon({ status }: { status: string }): React.JSX.Element {
  if (status === 'running' || status === 'queued' || status === 'saving') {
    return <LoaderCircle className="size-3 shrink-0 animate-spin text-sky-500" />
  }
  if (status === 'completed' || status === 'approved') {
    return <CheckCircle2 className="size-3 shrink-0 text-emerald-500" />
  }
  if (
    status === 'failed' ||
    status === 'blocked' ||
    status === 'needs_reconciliation' ||
    status === 'interrupted'
  ) {
    return <AlertCircle className="size-3 shrink-0 text-destructive" />
  }
  return <Clock className="size-3 shrink-0 text-muted-foreground/60" />
}

export function TeamPipelineBar({
  task,
  latestTurns,
  runsById,
  onInspectRun
}: {
  task?: TeamCollaborationTask | null
  latestTurns?: TeamTurn[]
  runsById: Map<string, TeamRun>
  onInspectRun: (runId: string) => void
}): React.JSX.Element | null {
  const steps = useMemo<PipelineStep[]>(() => {
    const taskNodes = task?.nodes ?? []
    if (taskNodes.length > 0) {
      const currentRound = task?.round ?? 0
      const roundNodes = taskNodes.filter((n) => (n.round ?? 0) === currentRound)
      const list = roundNodes.length > 0 ? roundNodes : taskNodes
      return list.map((node) => {
        const run = node.runId ? runsById.get(node.runId) : undefined
        const roleId = node.profileId || 'leader'
        return {
          id: node.id,
          roleId,
          label: TEAM_ROLE_LABELS[roleId] || roleId,
          stageLabel: node.stage ? TEAM_STAGE_LABELS[node.stage] || node.stage : undefined,
          status: node.status || run?.status || 'pending',
          runId: node.runId,
          model: run?.model
        }
      })
    }
    if (latestTurns && latestTurns.length > 0) {
      return latestTurns.map((turn) => {
        const run = turn.runId ? runsById.get(turn.runId) : undefined
        return {
          id: turn.id,
          roleId: turn.member?.id || 'member',
          label: turn.member?.name || '成员',
          status: turn.status || turn.state || run?.status || 'pending',
          runId: turn.runId,
          model: run?.model || turn.executionBinding?.model || turn.model
        }
      })
    }
    return []
  }, [latestTurns, runsById, task?.nodes, task?.round])

  const liveActivity = useMemo(() => {
    const activeStep = steps.find((s) => s.status === 'running' || s.status === 'queued')
    if (!activeStep?.runId) {
      return null
    }
    const run = runsById.get(activeStep.runId)
    const events = (run?.events ?? []).filter(
      (ev) => ev.type !== 'session' && (ev.command || ev.toolName || ev.message)
    )
    const latest = events.at(-1)
    if (!latest) {
      return {
        stepLabel: activeStep.label,
        runId: activeStep.runId,
        text: '正在准备上下文与工具...'
      }
    }
    const summary = latest.command || latest.message || latest.toolName || ''
    return {
      stepLabel: activeStep.label,
      runId: activeStep.runId,
      text: latest.toolName && latest.command ? `${latest.toolName}: ${latest.command}` : summary
    }
  }, [runsById, steps])

  if (steps.length === 0) {
    return null
  }

  return (
    <div className="flex flex-col gap-1.5 border-b border-border/70 bg-card/20 px-4 py-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[10.5px] font-medium text-muted-foreground">协作进度</span>
        {steps.map((step, idx) => {
          const badge = roleBadgeStyle(step.roleId)
          const isRunning = step.status === 'running' || step.status === 'queued'
          const clickable = Boolean(step.runId)
          return (
            <React.Fragment key={step.id}>
              {idx > 0 ? (
                <ChevronRight className="size-3 shrink-0 text-muted-foreground/40" />
              ) : null}
              <button
                type="button"
                disabled={!clickable}
                onClick={() => step.runId && onInspectRun(step.runId)}
                title={[
                  step.label,
                  step.stageLabel ? `阶段：${step.stageLabel}` : '',
                  step.model ? `模型：${step.model}` : '',
                  clickable ? '点击查看该步执行详情' : ''
                ]
                  .filter(Boolean)
                  .join(' · ')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                  isRunning
                    ? 'border-sky-500/40 bg-sky-500/10 text-foreground'
                    : 'border-border/80 bg-background text-foreground/90',
                  clickable && 'cursor-pointer hover:border-foreground/30 hover:bg-accent/50',
                  !clickable && 'cursor-default opacity-80'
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
                <span className="font-medium">{step.stageLabel || step.label}</span>
                <StepIcon status={step.status} />
              </button>
            </React.Fragment>
          )
        })}
      </div>

      {liveActivity ? (
        <button
          type="button"
          onClick={() => onInspectRun(liveActivity.runId)}
          className="flex min-w-0 items-center gap-1.5 rounded-md bg-sky-500/[0.06] px-2.5 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:bg-sky-500/10 hover:text-foreground"
        >
          <Terminal className="size-3 shrink-0 text-sky-500" />
          <span className="shrink-0 font-medium text-foreground/90">{liveActivity.stepLabel}</span>
          <span className="truncate font-mono text-[10.5px]">{liveActivity.text}</span>
        </button>
      ) : null}
    </div>
  )
}
