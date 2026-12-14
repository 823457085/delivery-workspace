import React from 'react'
import { DeliverySectionCard, DeliveryStatusPill } from '../../components/DeliveryPrimitives'

const STAGE_LABELS: Record<string, string> = {
  intake: '需求核对',
  tasks: '关联 Jira',
  design: '技术方案',
  development: '功能开发',
  verification: '验证',
  handoff: '提测 / 交接'
}

export function RequirementStageProgressCard({
  revision,
  stages
}: {
  revision: number
  stages: Record<string, { status: string; evidence?: string }>
}): React.JSX.Element {
  return (
    <DeliverySectionCard title="6 阶段交付进度" meta={`Rev ${revision}`}>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
        {Object.entries(STAGE_LABELS).map(([key, label]) => {
          const st = stages[key]
          const status = st?.status || 'pending'
          return (
            <div key={key} className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-2xs font-medium text-foreground">{label}</span>
                <DeliveryStatusPill
                  label={status}
                  tone={
                    status === 'completed'
                      ? 'success'
                      : status === 'blocked'
                        ? 'danger'
                        : status === 'in_progress'
                          ? 'active'
                          : 'neutral'
                  }
                />
              </div>
              {st?.evidence ? (
                <p className="mt-1 line-clamp-2 text-3xs text-muted-foreground">{st.evidence}</p>
              ) : null}
            </div>
          )
        })}
      </div>
    </DeliverySectionCard>
  )
}
