import React from 'react'
import { ExternalLink, Layers, Play, Radio, RotateCw, Square, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openDeliveryExternalUrl } from '../../lib/delivery-client'
import { openProjectInOrcaWorkspace } from '../../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'

export type PortProjectRef = { name: string; workspacePath: string; branch: string }
export type PortListener = {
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
  project?: PortProjectRef
}
export type PortEntry = { port: number; status: string; listeners: PortListener[] }
export type StoppedService = {
  id: string
  port: number
  service?: string
  process?: string
  command?: string
  cwd?: string
  manager?: string
  launchCommand?: string
  state?: string
  project?: PortProjectRef
}

export function PortServiceLists({
  tab,
  loading,
  selfPort,
  busyKey,
  listening,
  stopped,
  onRunAction
}: {
  tab: 'all' | 'listening' | 'stopped' | 'pm2'
  loading: boolean
  selfPort?: number
  busyKey: string | null
  listening: { entry: PortEntry; listener: PortListener }[]
  stopped: StoppedService[]
  onRunAction: (key: string, payload: Record<string, unknown>) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4">
      {tab !== 'stopped' ? (
        <DeliverySectionCard title="正在监听的服务" meta={`${listening.length}`}>
          {loading && listening.length === 0 ? (
            <DeliveryEmpty loading title="扫描本机监听端口..." />
          ) : listening.length === 0 ? (
            <DeliveryEmpty title="未发现匹配的活跃监听端口" />
          ) : (
            <div className="divide-y divide-border/70">
              {listening.map(({ entry, listener }) => {
                const isSelf = entry.port === selfPort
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
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {listener.project?.name || listener.service || listener.process}
                        </span>
                        {listener.manager ? (
                          <DeliveryStatusPill label={`PM2 · ${listener.manager}`} tone="active" />
                        ) : null}
                        {listener.project?.branch ? (
                          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
                            {listener.project.branch}
                          </span>
                        ) : null}
                        <span className="font-mono text-3xs text-muted-foreground">
                          PID {listener.pid}
                        </span>
                        {isSelf ? <DeliveryStatusPill label="内置后端" tone="active" /> : null}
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
                              onRunAction(rowKey, {
                                action: 'restart',
                                port: entry.port,
                                pid: listener.pid,
                                manager: listener.manager,
                                cwd: listener.cwd,
                                command: listener.launchCommand || listener.command,
                                service: listener.service,
                                mode: listener.mode,
                                project: listener.project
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
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `确认停止端口 :${entry.port}（${listener.manager || listener.process} / PID ${listener.pid}）？`
                                )
                              ) {
                                return
                              }
                              onRunAction(rowKey, {
                                action: 'stop',
                                port: entry.port,
                                pid: listener.pid,
                                manager: listener.manager,
                                cwd: listener.cwd,
                                command: listener.command,
                                service: listener.service,
                                mode: listener.mode,
                                project: listener.project
                              })
                            }}
                          >
                            <Square className="size-3.5 text-destructive" />
                          </Button>
                          {listener.manager ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={busyKey === rowKey}
                              title="从 PM2 删除"
                              onClick={() => {
                                if (
                                  !window.confirm(`确认从 PM2 彻底删除服务 ${listener.manager}？`)
                                ) {
                                  return
                                }
                                onRunAction(rowKey, {
                                  action: 'delete',
                                  port: entry.port,
                                  pid: listener.pid,
                                  manager: listener.manager,
                                  command: listener.command
                                })
                              }}
                            >
                              <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </DeliverySectionCard>
      ) : null}

      {tab !== 'listening' && stopped.length > 0 ? (
        <DeliverySectionCard title="已停止的可拉起服务" meta={`${stopped.length}`}>
          <div className="divide-y divide-border/70">
            {stopped.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.port > 0 ? (
                      <span className="font-mono text-2xs text-muted-foreground">:{item.port}</span>
                    ) : null}
                    <span className="truncate text-[13px] font-medium text-foreground">
                      {item.project?.name || item.service || item.manager || item.process}
                    </span>
                    {item.manager ? (
                      <DeliveryStatusPill
                        label={`PM2 · ${item.manager}`}
                        tone={item.state === 'errored' ? 'danger' : 'neutral'}
                      />
                    ) : null}
                  </div>
                  <p className="truncate font-mono text-3xs text-muted-foreground">
                    {item.cwd || item.command || item.launchCommand}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    disabled={busyKey === item.id}
                    onClick={() =>
                      onRunAction(item.id, {
                        action: 'start',
                        stoppedId: item.id,
                        ...(item.port > 0 ? { port: item.port } : {}),
                        ...(item.manager ? { manager: item.manager } : {}),
                        cwd: item.cwd,
                        command: item.command || item.launchCommand
                      })
                    }
                  >
                    <Play className="size-3" />
                    启动
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={busyKey === item.id}
                    title="移除记录"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `确认删除已停止服务 ${item.manager || item.service || item.id}？`
                        )
                      ) {
                        return
                      }
                      onRunAction(item.id, {
                        action: 'delete',
                        stoppedId: item.id,
                        ...(item.port > 0 ? { port: item.port } : {}),
                        ...(item.manager ? { manager: item.manager } : {})
                      })
                    }}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DeliverySectionCard>
      ) : null}
    </div>
  )
}
