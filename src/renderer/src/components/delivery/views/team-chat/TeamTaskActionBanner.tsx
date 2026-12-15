import React from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  RotateCcw,
  Users,
  XCircle
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TEAM_ROLE_LABELS } from './team-chat-helpers'
import type {
  TeamCollaborationTask,
  TeamPlanDecisionAction,
  TeamTaskDecisionAction
} from './team-chat-types'

export function TeamTaskActionBanner({
  task,
  submitting,
  onPlanAction,
  onTaskDecision
}: {
  task?: TeamCollaborationTask | null
  submitting: boolean
  onPlanAction: (taskId: string, planRevision: number, action: TeamPlanDecisionAction) => void
  onTaskDecision: (taskId: string, action: TeamTaskDecisionAction, nodeId?: string) => void
}): React.JSX.Element | null {
  if (!task) {
    return null
  }

  if (task.state === 'awaiting_plan') {
    const plan = task.plan
    const planRev = task.planRevision ?? 0
    const latestPlanNode = (task.nodes ?? []).findLast(
      (n) => n.stage === 'plan' && !['answer', 'coordinate'].includes(n.purpose || '')
    )
    const answeredReplyIds = new Set(
      (task.chat?.messages ?? []).map((m) => m.replyTo).filter(Boolean)
    )
    const blockingQuestions = (plan?.questions ?? []).filter(
      (q) =>
        q.blocking &&
        q.text &&
        !(
          latestPlanNode &&
          q.id &&
          answeredReplyIds.has(`plan-question:${latestPlanNode.id}:${q.id}`)
        )
    )
    return (
      <div className="ml-10 flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/[0.06] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
            <ClipboardCheck className="size-4 text-amber-500" />
            <span>计划已就绪，等待你确认后开始执行</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
            {plan?.templateId ? (
              <span className="rounded border border-border bg-background px-1.5 py-0.5">
                模板: {plan.templateId}
              </span>
            ) : null}
            {plan?.allowedPaths?.length ? (
              <span className="rounded border border-border bg-background px-1.5 py-0.5">
                范围: {plan.allowedPaths.length} 处
              </span>
            ) : null}
            {plan?.acceptanceCriteria?.length ? (
              <span className="rounded border border-border bg-background px-1.5 py-0.5">
                验收项: {plan.acceptanceCriteria.length} 条
              </span>
            ) : null}
          </div>
        </div>

        {blockingQuestions.length > 0 ? (
          <div className="rounded-lg border border-amber-500/25 bg-background/80 px-3 py-2 text-2xs text-foreground/90">
            <div className="mb-1 text-[11px] font-medium text-amber-500">待确认要点：</div>
            <ul className="flex flex-col gap-1">
              {blockingQuestions.map((q, idx) => (
                <li key={q.id || idx} className="leading-relaxed">
                  {idx + 1}. {q.text}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 px-3 text-2xs"
            disabled={submitting || blockingQuestions.length > 0}
            title={
              blockingQuestions.length > 0
                ? '请先点击上方问题卡片回复所有待确认要点后再确认计划'
                : undefined
            }
            onClick={() => onPlanAction(task.id, planRev, 'confirm')}
          >
            <CheckCircle2 className="size-3.5" />
            {submitting
              ? '提交中...'
              : blockingQuestions.length > 0
                ? '请先回复上方待确认问题'
                : '确认计划并开始执行'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 px-2.5 text-2xs"
            disabled={submitting}
            onClick={() => onPlanAction(task.id, planRev, 'replan')}
          >
            <RefreshCw className="size-3" />
            重新制定计划
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2.5 text-2xs text-muted-foreground hover:text-destructive"
            disabled={submitting}
            onClick={() => onPlanAction(task.id, planRev, 'cancel')}
          >
            <XCircle className="size-3" />
            取消本轮
          </Button>
          <span className="text-3xs text-muted-foreground">
            如需调整范围，也可直接在下方输入框回复修改意见
          </span>
        </div>
      </div>
    )
  }

  if (['blocked', 'needs_decision', 'needs_reconciliation'].includes(task.state)) {
    const failedNode = (task.nodes ?? [])
      .toReversed()
      .find((n) =>
        ['blocked', 'failed', 'needs_reconciliation', 'interrupted'].includes(n.status || '')
      )
    const roleLabel = failedNode?.profileId
      ? TEAM_ROLE_LABELS[failedNode.profileId] || failedNode.profileId
      : ''
    const detailText =
      failedNode?.error ||
      failedNode?.reason ||
      task.reason ||
      '当前协作流程遇到阻塞，需要选择处理方式。'

    return (
      <div className="ml-10 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/[0.06] p-4">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-destructive">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{roleLabel ? `「${roleLabel}」执行受阻` : '团队协作已暂停，需要你决定'}</span>
        </div>
        <p className="whitespace-pre-wrap text-2xs leading-relaxed text-foreground/90">
          {detailText}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 px-3 text-2xs"
            disabled={submitting}
            onClick={() => onTaskDecision(task.id, 'retry', failedNode?.id)}
          >
            <RotateCcw className="size-3" />
            重试当前步骤
          </Button>
          {task.state !== 'needs_reconciliation' ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-2xs"
                disabled={submitting}
                onClick={() => onTaskDecision(task.id, 'escalate', failedNode?.id)}
              >
                <ArrowUpCircle className="size-3" />
                升级模型继续
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-2xs"
                disabled={submitting}
                onClick={() => onTaskDecision(task.id, 'ask_leader')}
              >
                <Users className="size-3" />
                交由负责人重协
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2.5 text-2xs text-muted-foreground hover:text-destructive"
            disabled={submitting}
            onClick={() => onTaskDecision(task.id, 'cancel')}
          >
            <XCircle className="size-3" />
            终止任务
          </Button>
        </div>
      </div>
    )
  }

  return null
}
