import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Play, RotateCw, XCircle } from 'lucide-react'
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
import { ScanPreviewModal, type ScanPreviewData } from './execution/ScanPreviewModal'

type AutomationJob = {
  id: string
  issueKey: string
  issueUrl?: string
  title?: string
  summary?: string
  status: string
  categoryLabel?: string
  model?: string
  branch?: string
  workspacePath?: string
  mrUrl?: string
  error?: string
}

type PlanItem = {
  issue?: { key?: string; summary?: string; url?: string; status?: string }
  jobId?: string | null
  categoryLabel?: string
  model?: string
  action?: string
  dispatchable?: boolean
  dependencyKeys?: string[]
  jobStatus?: string | null
  targetBranch?: string
}

type ScanRun = {
  id: string
  trigger?: string
  source?: string
  localDate?: string
  startedAt?: string
  completedAt?: string
  issueCount?: number
  enqueuedCount?: number
  alreadyDoneCount?: number
  transitionUpdatedCount?: number
  transitionBlockedCount?: number
}

type AutomationPayload = {
  running?: boolean
  nextRun?: string
  jobs?: AutomationJob[]
  plan?: PlanItem[]
  runs?: ScanRun[]
}

export function ExecutionCenterView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'jobs' | 'plan' | 'runs'>('jobs')
  const [automation, setAutomation] = useState<AutomationPayload>({})
  const [preview, setPreview] = useState<ScanPreviewData | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [busyJobId, setBusyJobId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<AutomationPayload>('/api/source/automation')
      setAutomation(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取自动化队列失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleScanPreview = async (): Promise<void> => {
    setPreviewing(true)
    try {
      const res = await deliveryGet<ScanPreviewData>('/api/source/scan-preview')
      setPreview(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '巡检预览失败')
    } finally {
      setPreviewing(false)
    }
  }

  const handleRunScan = async (): Promise<void> => {
    if (!preview?.id || scanning) {
      return
    }
    setScanning(true)
    try {
      await deliveryMutate('/api/source/scan', {
        body: { previewId: preview.id },
        confirmed: true
      })
      toast.success('已按预览方案执行自动巡检')
      setPreview(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '触发自动巡检失败')
    } finally {
      setScanning(false)
    }
  }

  const handleUpdateJob = async (id: string, status: 'pending' | 'cancelled'): Promise<void> => {
    setBusyJobId(id)
    try {
      await deliveryMutate('/api/source/job-update', {
        body: { id, status },
        confirmed: true
      })
      toast.success(status === 'pending' ? '任务已重新入队' : '任务已取消')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新任务状态失败')
    } finally {
      setBusyJobId('')
    }
  }

  const jobs = automation.jobs ?? []
  const plan = automation.plan ?? []
  const runs = automation.runs ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="自动化交付队列"
        subtitle={
          automation.nextRun
            ? `下次巡检：${new Date(automation.nextRun).toLocaleString('zh-CN')} · 支持两步式预览巡检与队列干预`
            : '自动化任务队列、排期计划与巡检运行历史'
        }
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            disabled={previewing}
            onClick={() => void handleScanPreview()}
          >
            <Play className="size-3.5" />
            {previewing ? '预览中...' : '只读巡检预览'}
          </Button>
        }
      />

      <DeliveryMetricStrip
        items={[
          { label: '自动化任务', value: jobs.length, onClick: () => setTab('jobs') },
          { label: '交付计划', value: plan.length, onClick: () => setTab('plan') },
          { label: '巡检记录', value: runs.length, onClick: () => setTab('runs') }
        ]}
      />

      <div className="flex items-center gap-1 border-b border-border px-5 py-1.5">
        {(
          [
            ['jobs', `执行队列 (${jobs.length})`],
            ['plan', `交付计划 (${plan.length})`],
            ['runs', `巡检历史 (${runs.length})`]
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
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-accent/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-2xs font-semibold text-foreground">
                          {job.issueKey}
                        </span>
                        <span className="truncate text-[13px] text-foreground">
                          {job.summary || job.title || '未命名任务'}
                        </span>
                        {job.categoryLabel ? (
                          <span className="rounded border border-border px-1.5 py-px text-[10px] text-muted-foreground">
                            {job.categoryLabel}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                        {[job.model, job.branch, job.workspacePath].filter(Boolean).join(' · ') ||
                          '—'}
                      </p>
                      {job.error ? (
                        <p className="mt-0.5 truncate font-mono text-3xs text-destructive">
                          {job.error}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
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
                      {['failed', 'cancelled'].includes(job.status) ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 gap-1 px-2 text-3xs"
                          disabled={busyJobId === job.id}
                          onClick={() => void handleUpdateJob(job.id, 'pending')}
                        >
                          <RotateCw className="size-3" />
                          重入队
                        </Button>
                      ) : null}
                      {['pending', 'running'].includes(job.status) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={busyJobId === job.id}
                          title="取消任务"
                          onClick={() => void handleUpdateJob(job.id, 'cancelled')}
                        >
                          <XCircle className="size-3.5 text-muted-foreground hover:text-destructive" />
                        </Button>
                      ) : null}
                      {job.mrUrl || job.issueUrl ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void openDeliveryExternalUrl((job.mrUrl || job.issueUrl)!)}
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
                    key={item.jobId || `${item.issue?.key || 'plan'}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.issue?.key ? (
                          <span className="font-mono text-2xs font-semibold text-foreground">
                            {item.issue.key}
                          </span>
                        ) : null}
                        <span className="truncate text-[13px] text-foreground">
                          {item.issue?.summary || '计划项'}
                        </span>
                        {item.categoryLabel ? (
                          <span className="rounded border border-border px-1.5 py-px text-[10px] text-muted-foreground">
                            {item.categoryLabel}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                        {[
                          item.action ? `动作：${item.action}` : '',
                          item.targetBranch ? `分支：${item.targetBranch}` : '',
                          item.dependencyKeys?.length
                            ? `依赖：${item.dependencyKeys.join(', ')}`
                            : ''
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {item.jobStatus ? <DeliveryStatusPill label={item.jobStatus} /> : null}
                      {item.dispatchable ? (
                        <DeliveryStatusPill label="可派发" tone="success" />
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </DeliverySectionCard>
          )
        ) : runs.length === 0 ? (
          <DeliveryEmpty title="暂无巡检历史" />
        ) : (
          <DeliverySectionCard title="自动巡检历史" meta={`${runs.length}`}>
            <div className="divide-y divide-border/70">
              {runs.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-mono text-2xs text-foreground">
                      <span>
                        {run.localDate || run.startedAt?.slice(0, 16) || run.id.slice(0, 8)}
                      </span>
                      {run.trigger ? (
                        <span className="text-3xs text-muted-foreground">[{run.trigger}]</span>
                      ) : null}
                      {run.source ? (
                        <span className="text-3xs text-muted-foreground">{run.source}</span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                      扫描 {run.issueCount ?? 0} 项 · 入队 {run.enqueuedCount ?? 0} · 已完成{' '}
                      {run.alreadyDoneCount ?? 0} · 流转成功 {run.transitionUpdatedCount ?? 0} ·
                      阻塞 {run.transitionBlockedCount ?? 0}
                    </p>
                  </div>
                  <DeliveryStatusPill
                    label={run.completedAt ? '已完成' : '运行中'}
                    tone={run.completedAt ? 'success' : 'active'}
                  />
                </div>
              ))}
            </div>
          </DeliverySectionCard>
        )}
      </div>

      {preview ? (
        <ScanPreviewModal
          preview={preview}
          scanning={scanning}
          onClose={() => setPreview(null)}
          onConfirm={() => void handleRunScan()}
        />
      ) : null}
    </div>
  )
}
