import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Play } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import {
  DeliveryEmpty,
  DeliveryMetricStrip,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

type AutomationPayload = {
  jobs?: {
    id: string
    issueKey: string
    issueUrl?: string
    title: string
    status: string
    stage?: string
  }[]
  plan?: {
    id?: string
    issueKey?: string
    title?: string
    status?: string
    scheduledSlot?: string
    summary?: string
  }[]
  runs?: {
    id: string
    trigger?: string
    status: string
    localDate?: string
    scheduledSlot?: string
    startedAt?: string
    summary?: string
  }[]
}

export function ExecutionCenterView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'jobs' | 'plan' | 'runs'>('jobs')
  const [automation, setAutomation] = useState<AutomationPayload>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<AutomationPayload>('/api/source/automation')
      setAutomation(res)
    } catch {
      // keep prior state on transient error
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleScanPreview = async (): Promise<void> => {
    try {
      await deliveryMutate('/api/source/scan-preview', { body: {} })
      toast.success('已触发只读巡检预览')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '扫描失败')
    }
  }

  const jobs = automation.jobs ?? []
  const plan = automation.plan ?? []
  const runs = automation.runs ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="自动化交付队列"
        subtitle="自动化任务队列、排期计划与执行运行历史"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() => void handleScanPreview()}
          >
            <Play className="size-3.5" />
            只读巡检预览
          </Button>
        }
      />

      <DeliveryMetricStrip
        items={[
          { label: '自动化任务', value: jobs.length, onClick: () => setTab('jobs') },
          { label: '交付计划', value: plan.length, onClick: () => setTab('plan') },
          { label: '运行记录', value: runs.length, onClick: () => setTab('runs') }
        ]}
      />

      <div className="flex items-center gap-1 border-b border-border px-5 py-1.5">
        {(
          [
            ['jobs', `执行队列 (${jobs.length})`],
            ['plan', `交付计划 (${plan.length})`],
            ['runs', `运行历史 (${runs.length})`]
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
              tab === id
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-accent/50'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        {tab === 'jobs' ? (
          jobs.length === 0 ? (
            <DeliveryEmpty loading={loading} title="当前没有队列任务" />
          ) : (
            <DeliverySectionCard title="任务队列" meta={`${jobs.length}`}>
              <div className="divide-y divide-border/70">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-accent/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-2xs font-semibold text-foreground">
                          {job.issueKey}
                        </span>
                        <span className="truncate text-[13px] text-foreground">{job.title}</span>
                      </div>
                      {job.stage ? (
                        <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                          阶段：{job.stage}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <DeliveryStatusPill
                        label={job.status}
                        tone={
                          job.status === 'done' || job.status === 'completed'
                            ? 'success'
                            : job.status === 'failed'
                              ? 'danger'
                              : 'active'
                        }
                      />
                      {job.issueUrl ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void openDeliveryExternalUrl(job.issueUrl!)}
                        >
                          <ExternalLink className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </DeliverySectionCard>
          )
        ) : tab === 'plan' ? (
          plan.length === 0 ? (
            <DeliveryEmpty title="暂无交付计划项" />
          ) : (
            <DeliverySectionCard title="交付计划" meta={`${plan.length}`}>
              <div className="divide-y divide-border/70">
                {plan.map((item, idx) => (
                  <div
                    key={item.id || `${item.issueKey}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {item.issueKey ? (
                          <span className="font-mono text-2xs font-semibold text-foreground">
                            {item.issueKey}
                          </span>
                        ) : null}
                        <span className="truncate text-[13px] text-foreground">
                          {item.title || item.summary || '计划项'}
                        </span>
                      </div>
                      {item.scheduledSlot ? (
                        <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                          排期窗口：{item.scheduledSlot}
                        </p>
                      ) : null}
                    </div>
                    {item.status ? <DeliveryStatusPill label={item.status} /> : null}
                  </div>
                ))}
              </div>
            </DeliverySectionCard>
          )
        ) : runs.length === 0 ? (
          <DeliveryEmpty title="暂无运行历史" />
        ) : (
          <DeliverySectionCard title="执行运行历史" meta={`${runs.length}`}>
            <div className="divide-y divide-border/70">
              {runs.map((run) => (
                <div key={run.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-mono text-2xs text-foreground">
                      <span>
                        {run.localDate || run.startedAt?.slice(0, 10) || run.id.slice(0, 8)}
                      </span>
                      {run.scheduledSlot ? (
                        <span className="text-muted-foreground">· {run.scheduledSlot}</span>
                      ) : null}
                      {run.trigger ? (
                        <span className="text-3xs text-muted-foreground">[{run.trigger}]</span>
                      ) : null}
                    </div>
                    {run.summary ? (
                      <p className="mt-0.5 truncate text-2xs text-muted-foreground">
                        {run.summary}
                      </p>
                    ) : null}
                  </div>
                  <DeliveryStatusPill
                    label={run.status}
                    tone={
                      run.status === 'completed' || run.status === 'success'
                        ? 'success'
                        : run.status === 'failed'
                          ? 'danger'
                          : 'neutral'
                    }
                  />
                </div>
              ))}
            </div>
          </DeliverySectionCard>
        )}
      </div>
    </div>
  )
}
