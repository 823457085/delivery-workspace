import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { DeliveryMetricStrip, DeliveryViewHeader } from '../components/DeliveryPrimitives'
import {
  CreatePortServiceModal,
  type LocalProjectOption
} from './port-monitor/CreatePortServiceModal'
import {
  PortServiceLists,
  type PortEntry,
  type PortListener,
  type StoppedService
} from './port-monitor/PortServiceLists'

type PortSnapshot = {
  selfPort?: number
  ports?: PortEntry[]
  stopped?: StoppedService[]
  summary?: {
    listeningPorts?: number
    processCount?: number
    projectCount?: number
    pm2Count?: number
    stoppedCount?: number
  }
}

export function PortMonitorView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [snapshot, setSnapshot] = useState<PortSnapshot>({})
  const [projects, setProjects] = useState<LocalProjectOption[]>([])
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [portQueryInput, setPortQueryInput] = useState('')
  const [appliedPortQuery, setAppliedPortQuery] = useState('')
  const [keyword, setKeyword] = useState('')
  const [tab, setTab] = useState<'all' | 'listening' | 'stopped' | 'pm2'>('all')
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(
    async (portsSpec = appliedPortQuery) => {
      setLoading(true)
      try {
        const qs = portsSpec.trim() ? `?ports=${encodeURIComponent(portsSpec.trim())}` : ''
        const res = await deliveryGet<PortSnapshot>(`/api/ports${qs}`)
        setSnapshot(res)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '扫描端口失败')
      } finally {
        setLoading(false)
      }
    },
    [appliedPortQuery]
  )

  useEffect(() => {
    void load()
  }, [load, liveTick])

  useEffect(() => {
    void deliveryGet<{ projects?: LocalProjectOption[] }>('/api/source/projects')
      .then((res) => setProjects(res.projects ?? []))
      .catch(() => {})
  }, [])

  const runPortAction = async (key: string, payload: Record<string, unknown>): Promise<boolean> => {
    setBusyKey(key)
    try {
      const body = appliedPortQuery.trim()
        ? { ...payload, ports: appliedPortQuery.trim() }
        : payload
      const res = await deliveryMutate<{ message?: string; snapshot?: PortSnapshot }>(
        '/api/ports/action',
        { body, confirmed: true }
      )
      toast.success(res.message || '操作已完成')
      if (res.snapshot) {
        setSnapshot(res.snapshot)
      } else {
        await load()
      }
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '端口操作失败')
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const allListeners = useMemo(() => {
    const rows: { entry: PortEntry; listener: PortListener }[] = []
    for (const entry of snapshot.ports ?? []) {
      for (const listener of entry.listeners ?? []) {
        rows.push({ entry, listener })
      }
    }
    return rows
  }, [snapshot.ports])

  const needle = keyword.trim().toLowerCase()
  const filteredListening = useMemo(
    () =>
      allListeners.filter(({ entry, listener }) => {
        if (tab === 'stopped') {
          return false
        }
        if (tab === 'pm2' && !listener.manager) {
          return false
        }
        if (!needle) {
          return true
        }
        return [
          String(entry.port),
          listener.process,
          listener.service,
          listener.manager,
          listener.cwd,
          listener.command,
          listener.project?.name,
          listener.project?.branch
        ]
          .filter(Boolean)
          .some((x) => x!.toLowerCase().includes(needle))
      }),
    [allListeners, needle, tab]
  )

  const filteredStopped = useMemo(
    () =>
      (snapshot.stopped ?? []).filter((item) => {
        if (tab === 'listening') {
          return false
        }
        if (tab === 'pm2' && !item.manager) {
          return false
        }
        if (!needle) {
          return true
        }
        return [
          String(item.port || ''),
          item.service,
          item.process,
          item.manager,
          item.cwd,
          item.command,
          item.launchCommand,
          item.project?.name
        ]
          .filter(Boolean)
          .some((x) => x!.toLowerCase().includes(needle))
      }),
    [needle, snapshot.stopped, tab]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="端口检测与进程治理"
        subtitle="实时扫描本机监听端口与 PM2 服务，支持新建、重启、安全停服与删除记录"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="size-3.5" />
            拉起服务
          </Button>
        }
      />

      <DeliveryMetricStrip
        items={[
          {
            label: '监听端口',
            value: snapshot.summary?.listeningPorts ?? snapshot.ports?.length ?? 0
          },
          { label: '活跃进程', value: snapshot.summary?.processCount ?? allListeners.length },
          { label: 'PM2 托管', value: snapshot.summary?.pm2Count ?? 0 },
          {
            label: '已停止服务',
            value: snapshot.summary?.stoppedCount ?? snapshot.stopped?.length ?? 0
          }
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2">
        <div className="flex items-center gap-1">
          {(
            [
              ['all', '全部'],
              ['listening', `监听中 (${allListeners.length})`],
              ['stopped', `已停止 (${snapshot.stopped?.length ?? 0})`],
              ['pm2', 'PM2']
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
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-7 w-[190px] items-center gap-1.5 rounded-md border border-input bg-transparent px-2 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[2px] focus-within:ring-ring/40 dark:bg-input/30">
            <Search className="size-3 shrink-0 text-muted-foreground" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜端口 / 项目 / 命令..."
              className="min-w-0 flex-1 bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground/60"
            />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const next = portQueryInput.trim()
              if (next === appliedPortQuery) {
                void load(next)
              } else {
                setAppliedPortQuery(next)
              }
            }}
            className="flex items-center gap-1"
          >
            <input
              value={portQueryInput}
              onChange={(e) => {
                const next = e.target.value
                setPortQueryInput(next)
                if (!next.trim() && appliedPortQuery) {
                  setAppliedPortQuery('')
                }
              }}
              placeholder="指定端口如 5173,8080-8090"
              className="h-7 w-[175px] rounded-md border border-input bg-transparent px-2 font-mono text-3xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
            />
            <Button type="submit" variant="outline" size="sm" className="h-7 px-2 text-3xs">
              查询
            </Button>
          </form>
        </div>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <PortServiceLists
          tab={tab}
          loading={loading}
          selfPort={snapshot.selfPort}
          busyKey={busyKey}
          listening={filteredListening}
          stopped={filteredStopped}
          onRunAction={(key, payload) => void runPortAction(key, payload)}
        />
      </div>

      {createOpen ? (
        <CreatePortServiceModal
          projects={projects}
          busy={busyKey === 'create'}
          onClose={() => setCreateOpen(false)}
          onSubmit={async (payload) => {
            const ok = await runPortAction('create', payload)
            if (ok) {
              setCreateOpen(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}
