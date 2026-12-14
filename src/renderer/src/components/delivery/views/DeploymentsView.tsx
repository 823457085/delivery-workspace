import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Play, Rocket, ShieldCheck } from 'lucide-react'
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

type DeploymentProject = {
  id: string
  name: string
  repository?: string
  branches?: string[]
}

type DeploymentBinding = {
  id: string
  projectId: string
  environment: string
  jobFullName: string
}

type DeploymentRun = {
  id: string
  projectName: string
  environment: string
  jobFullName: string
  status: string
  provider?: string
  buildNumber?: number
  buildUrl?: string
  createdAt?: string
  error?: string
}

type DeploymentSnapshot = {
  config?: { baseUrl?: string; username?: string; hasToken?: boolean }
  yunxiao?: { hasToken?: boolean }
  projects?: DeploymentProject[]
  bindings?: DeploymentBinding[]
  runs?: DeploymentRun[]
}

export function DeploymentsView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<DeploymentSnapshot>({})
  const [tab, setTab] = useState<'bindings' | 'runs'>('bindings')
  const [triggeringId, setTriggeringId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<DeploymentSnapshot>('/api/deployments')
      setData(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取部署数据失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const projectsById = new Map((data.projects ?? []).map((p) => [p.id, p]))
  const bindings = data.bindings ?? []
  const runs = data.runs ?? []

  const handleCheckConnection = async (): Promise<void> => {
    try {
      const res = await deliveryMutate<{ message?: string; ok?: boolean }>(
        '/api/deployments/connection/check',
        { body: {} }
      )
      toast.success(res.message || 'Jenkins 连接正常')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '连接检测失败')
    }
  }

  const handleTrigger = async (binding: DeploymentBinding): Promise<void> => {
    const project = projectsById.get(binding.projectId)
    const confirmed = window.confirm(
      `确认触发部署？\n项目：${project?.name || binding.projectId}\n环境：${binding.environment}\n任务：${binding.jobFullName}`
    )
    if (!confirmed) {
      return
    }
    setTriggeringId(binding.id)
    try {
      await deliveryMutate('/api/deployments/runs', {
        body: { bindingId: binding.id, parameters: {} },
        confirmed: true
      })
      toast.success(`已触发 ${binding.environment} 部署任务`)
      setTab('runs')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '触发部署失败')
    } finally {
      setTriggeringId(null)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="项目部署 · Jenkins & 云效"
        subtitle={
          data.config?.baseUrl
            ? `Jenkins: ${data.config.baseUrl} · 云效 Token: ${data.yunxiao?.hasToken ? '已配置' : '未配置'}`
            : '统一管理 Jenkins 与云效构建流水线、绑定关系与发版记录'
        }
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() => void handleCheckConnection()}
          >
            <ShieldCheck className="size-3.5" />
            检测 Jenkins 连通性
          </Button>
        }
      />

      <DeliveryMetricStrip
        items={[
          { label: '关联项目', value: data.projects?.length ?? 0 },
          { label: '已绑定流水线', value: bindings.length, onClick: () => setTab('bindings') },
          { label: '历史构建', value: runs.length, onClick: () => setTab('runs') },
          {
            label: '成功构建',
            value: runs.filter((r) => r.status === 'success').length
          }
        ]}
      />

      <div className="flex items-center gap-1 border-b border-border px-5 py-1.5">
        <button
          type="button"
          onClick={() => setTab('bindings')}
          className={cn(
            'rounded-md px-2.5 py-1 text-2xs font-medium',
            tab === 'bindings'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50'
          )}
        >
          已绑定部署任务 ({bindings.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('runs')}
          className={cn(
            'rounded-md px-2.5 py-1 text-2xs font-medium',
            tab === 'runs'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50'
          )}
        >
          发版记录 ({runs.length})
        </button>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        {tab === 'bindings' ? (
          bindings.length === 0 ? (
            <DeliveryEmpty loading={loading} title="暂无已绑定的 Jenkins / 云效流水线" />
          ) : (
            <DeliverySectionCard title="流水线绑定清单" meta={`${bindings.length}`}>
              <div className="divide-y divide-border/70">
                {bindings.map((binding) => {
                  const project = projectsById.get(binding.projectId)
                  return (
                    <div
                      key={binding.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Rocket className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {project?.name || binding.projectId}
                          </span>
                          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs uppercase text-muted-foreground">
                            {binding.environment}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                          {binding.jobFullName}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 gap-1.5 text-2xs"
                        disabled={triggeringId === binding.id}
                        onClick={() => void handleTrigger(binding)}
                      >
                        <Play className="size-3" />
                        {triggeringId === binding.id ? '触发中...' : '触发构建'}
                      </Button>
                    </div>
                  )
                })}
              </div>
            </DeliverySectionCard>
          )
        ) : runs.length === 0 ? (
          <DeliveryEmpty title="暂无发版构建记录" />
        ) : (
          <DeliverySectionCard title="最近发版记录" meta={`${runs.length}`}>
            <div className="divide-y divide-border/70">
              {runs.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-foreground">
                        {run.projectName}
                      </span>
                      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                        {run.environment}
                      </span>
                      {run.provider ? (
                        <span className="font-mono text-3xs text-muted-foreground">
                          [{run.provider}]
                        </span>
                      ) : null}
                      {run.buildNumber ? (
                        <span className="font-mono text-3xs text-muted-foreground">
                          #{run.buildNumber}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                      {run.jobFullName}
                      {run.createdAt ? ` · ${new Date(run.createdAt).toLocaleString('zh-CN')}` : ''}
                    </p>
                    {run.error ? (
                      <p className="mt-1 font-mono text-3xs text-destructive">{run.error}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <DeliveryStatusPill
                      label={run.status}
                      tone={
                        run.status === 'success'
                          ? 'success'
                          : run.status === 'failed'
                            ? 'danger'
                            : run.status === 'running' || run.status === 'queued'
                              ? 'active'
                              : 'neutral'
                      }
                    />
                    {run.buildUrl ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => void openDeliveryExternalUrl(run.buildUrl!)}
                      >
                        <ExternalLink className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </DeliverySectionCard>
        )}
      </div>
    </div>
  )
}
