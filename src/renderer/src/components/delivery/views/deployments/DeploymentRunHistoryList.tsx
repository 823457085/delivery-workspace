import React from 'react'
import { cn } from '@/lib/class-names'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import {
  DEPLOYMENT_STATUS_LABELS,
  formatDeployTime,
  statusTone,
  type DeploymentRun
} from './deployments-types'

export function DeploymentRunHistoryList({
  runs,
  selectedRunId,
  onSelectRun
}: {
  runs: DeploymentRun[]
  selectedRunId?: string
  onSelectRun: (run: DeploymentRun) => void
}): React.JSX.Element {
  return (
    <aside className="flex flex-col border-b border-border bg-muted/20 lg:border-r lg:border-b-0">
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
        <span className="text-xs font-medium text-foreground">部署记录</span>
        <span className="font-mono text-3xs text-muted-foreground">{runs.length} 条</span>
      </div>
      <div className="scrollbar-sleek max-h-[340px] flex-1 space-y-1 overflow-y-auto p-2">
        {runs.length === 0 ? (
          <p className="px-2 py-4 text-center text-2xs text-muted-foreground">暂无运行记录</p>
        ) : (
          runs.map((run) => (
            <button
              key={run.id}
              type="button"
              onClick={() => onSelectRun(run)}
              className={cn(
                'block w-full rounded-md border px-2.5 py-2 text-left transition-colors',
                selectedRunId === run.id
                  ? 'border-border bg-card shadow-2xs'
                  : 'border-transparent hover:bg-accent/50'
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-xs font-medium text-foreground">
                  {run.environment}
                </span>
                <DeliveryStatusPill
                  label={run.result || DEPLOYMENT_STATUS_LABELS[run.status] || run.status}
                  tone={statusTone(run.status)}
                />
              </div>
              <div className="mt-1 truncate font-mono text-3xs text-muted-foreground">
                {run.provider === 'yunxiao'
                  ? `云效 #${run.pipelineRunId || '待返回'}`
                  : run.buildNumber
                    ? `Jenkins #${run.buildNumber}`
                    : run.queueId
                      ? `排队 #${run.queueId}`
                      : '等待构建编号'}
              </div>
              <div className="mt-0.5 text-3xs text-muted-foreground/80">
                {formatDeployTime(run.createdAt)}
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  )
}
