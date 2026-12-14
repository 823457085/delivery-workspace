import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Layers, Play, Radio, RotateCw, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import { openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryMetricStrip,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

type PortListener = {
  port: number
  address: string
  pid: number
  process: string
  command: string
  cwd: string
  service?: string
  mode?: string
  manager?: string
  launchCommand?: string
  project?: { name: string; workspacePath: string; branch: string }
}

type PortEntry = {
  port: number
  status: string
  listeners: PortListener[]
}

type StoppedService = {
  id: string
  port: number
  service?: string
  process?: string
  cwd?: string
  launchCommand?: string
  state?: string
  project?: { name: string; workspacePath: string; branch: string }
}

type PortSnapshot = {
  selfPort?: number
  ports?: PortEntry[]
  stopped?: StoppedService[]
  summary?: {
    listeningPorts?: number
    processCount?: number
    projectCount?: number
    stoppedCount?: number
  }
}

export function PortMonitorView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [snapshot, setSnapshot] = useState<PortSnapshot>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<PortSnapshot>('/api/ports')
      setSnapshot(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '扫描端口失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const runPortAction = async (key: string, payload: Record<string, unknown>): Promise<void> => {
    setBusyKey(key)
    try {
      const res = await deliveryMutate<{ message?: string; snapshot?: PortSnapshot }>(
        '/api/ports/action',
        { body: payload, confirmed: true }
      )
      toast.success(res.message || '操作已完成')
      if (res.snapshot) {
        setSnapshot(res.snapshot)
      } else {
        await load()
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '端口操作失败')
    } finally {
      setBusyKey(null)
    }
  }

  const ports = snapshot.ports ?? []
  const stopped = snapshot.stopped ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="端口检测与进程治理"
        subtitle="实时扫描本机监听端口、自动归属 Git 项目与分支，支持一键停止/重启与直达代码工作区"
        onRefresh={() => void load()}
        refreshing={loading}
      />

      <DeliveryMetricStrip
        items={[
          { label: '监听端口', value: snapshot.summary?.listeningPorts ?? ports.length },
          { label: '活跃进程', value: snapshot.summary?.processCount ?? ports.length },
          { label: '归属项目', value: snapshot.summary?.projectCount ?? 0 },
          { label: '已停止服务', value: snapshot.summary?.stoppedCount ?? stopped.length }
        ]}
      />

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="flex flex-col gap-4">
          <DeliverySectionCard title="正在监听的服务" meta={`${ports.length}`}>
            {loading && ports.length === 0 ? (
              <DeliveryEmpty loading title="扫描本机监听端口..." />
            ) : ports.length === 0 ? (
              <DeliveryEmpty title="未发现活跃开发监听端口" />
            ) : (
              <div className="divide-y divide-border/70">
                {ports.map((entry) => {
                  const listener = entry.listeners?.[0]
                  if (!listener) {
                    return null
                  }
                  const isSelf = entry.port === snapshot.selfPort
                  const rowKey = `${entry.port}:${listener.pid}`
                  return (
                    <div
                      key={rowKey}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Radio className="size-3.5 shrink-0 text-emerald-500" />
                          <span className="font-mono text-[13px] font-semibold text-foreground">
                            :{entry.port}
                          </span>
                          <span className="text-[13px] font-medium text-foreground">
                            {listener.project?.name || listener.service || listener.process}
                          </span>
                          {listener.project?.branch ? (
                            <span className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                              {listener.project.branch}
                            </span>
                          ) : null}
                          <span className="font-mono text-3xs text-muted-foreground">
                            PID {listener.pid}
                          </span>
                          {isSelf ? (
                            <DeliveryStatusPill label="Delivery 后端" tone="active" />
                          ) : null}
                        </div>
                        <p className="mt-1 truncate font-mono text-3xs text-muted-foreground">
                          {listener.cwd || listener.command}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 text-2xs"
                          onClick={() =>
                            void openDeliveryExternalUrl(`http://127.0.0.1:${entry.port}`)
                          }
                        >
                          <ExternalLink className="size-3" />
                          访问
                        </Button>
                        {listener.project?.workspacePath ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 gap-1 text-2xs"
                            onClick={() =>
                              void openProjectInOrcaWorkspace(
                                listener.project!.workspacePath,
                                listener.project!.name
                              )
                            }
                          >
                            <Layers className="size-3" />
                            工作区
                          </Button>
                        ) : null}
                        {!isSelf ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={busyKey === rowKey}
                              title="重启服务"
                              onClick={() =>
                                void runPortAction(rowKey, {
                                  action: 'restart',
                                  port: entry.port,
                                  pid: listener.pid,
                                  manager: listener.manager,
                                  cwd: listener.cwd,
                                  command: listener.command,
                                  launchCommand: listener.launchCommand,
                                  service: listener.service
                                })
                              }
                            >
                              <RotateCw className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={busyKey === rowKey}
                              title="停止服务"
                              onClick={() =>
                                void runPortAction(rowKey, {
                                  action: 'stop',
                                  port: entry.port,
                                  pid: listener.pid,
                                  manager: listener.manager
                                })
                              }
                            >
                              <Square className="size-3.5 text-destructive" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </DeliverySectionCard>

          {stopped.length > 0 ? (
            <DeliverySectionCard title="已停止的可拉起服务" meta={`${stopped.length}`}>
              <div className="divide-y divide-border/70">
                {stopped.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-2xs text-muted-foreground">
                          :{item.port}
                        </span>
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {item.project?.name || item.service || item.process}
                        </span>
                      </div>
                      <p className="truncate font-mono text-3xs text-muted-foreground">
                        {item.cwd || item.launchCommand}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 gap-1 text-2xs"
                      disabled={busyKey === item.id}
                      onClick={() =>
                        void runPortAction(item.id, {
                          action: 'start',
                          stoppedId: item.id,
                          port: item.port,
                          cwd: item.cwd,
                          launchCommand: item.launchCommand
                        })
                      }
                    >
                      <Play className="size-3" />
                      启动
                    </Button>
                  </div>
                ))}
              </div>
            </DeliverySectionCard>
          ) : null}
        </div>
      </div>
    </div>
  )
}
