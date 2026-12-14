import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Network, Play, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { copyToClipboard, launchOrcaAgentTask } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

type ApiEndpoint = {
  id: string
  name?: string
  title?: string
  method: string
  path: string
  group?: string
  tag?: string
  status?: string
  summary?: string
  description?: string
}

type InterfaceProject = {
  id: string
  name: string
  description?: string
  baseUrl?: string
  endpoints?: ApiEndpoint[]
  apis?: ApiEndpoint[]
  endpointCount?: number
}

export function InterfaceCenterView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<InterfaceProject[]>([])
  const [selectedProjId, setSelectedProjId] = useState('')
  const [detail, setDetail] = useState<InterfaceProject | null>(null)
  const [query, setQuery] = useState('')
  const [selectedEp, setSelectedEp] = useState<ApiEndpoint | null>(null)
  const [debugUrl, setDebugUrl] = useState('')
  const [debugBody, setDebugBody] = useState('{}')
  const [debugResp, setDebugResp] = useState('')
  const [debugging, setDebugging] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ projects?: InterfaceProject[] }>('/api/interface-center')
      const list = res.projects ?? []
      setProjects(list)
      setSelectedProjId((prev) => prev || list[0]?.id || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取接口联调中心失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  useEffect(() => {
    if (!selectedProjId) {
      return
    }
    let cancelled = false
    void deliveryGet<InterfaceProject>(
      `/api/interface-center/projects/${encodeURIComponent(selectedProjId)}`
    )
      .then((res) => {
        if (!cancelled) {
          setDetail(res)
          const eps = res.endpoints ?? res.apis ?? []
          setSelectedEp(eps[0] ?? null)
        }
      })
      .catch(() => {
        if (!cancelled) {
          const fallback = projects.find((p) => p.id === selectedProjId) ?? null
          setDetail(fallback)
          setSelectedEp(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [projects, selectedProjId])

  const endpoints = useMemo(() => {
    const raw = detail?.endpoints ?? detail?.apis ?? []
    const q = query.trim().toLowerCase()
    if (!q) {
      return raw
    }
    return raw.filter(
      (ep) =>
        ep.path.toLowerCase().includes(q) ||
        (ep.name || ep.title || '').toLowerCase().includes(q) ||
        ep.method.toLowerCase().includes(q)
    )
  }, [detail, query])

  const handleDebugSend = async (): Promise<void> => {
    if (!selectedEp) {
      return
    }
    setDebugging(true)
    setDebugResp('')
    try {
      const res = await deliveryMutate<unknown>('/api/interface-center/debug', {
        body: {
          projectId: selectedProjId,
          endpointId: selectedEp.id,
          method: selectedEp.method,
          url: debugUrl.trim() || `${detail?.baseUrl || ''}${selectedEp.path}`,
          body: debugBody
        }
      })
      setDebugResp(typeof res === 'string' ? res : JSON.stringify(res, null, 2))
    } catch (error) {
      setDebugResp(error instanceof Error ? error.message : '调试请求失败')
    } finally {
      setDebugging(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="接口联调中心"
        subtitle={`共 ${projects.length} 个 OpenAPI / BFF / Apifox 接口项目，支持检索、在线联调与 AI 代码生成`}
        onRefresh={() => void load()}
        refreshing={loading}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Project list */}
        <div className="flex w-[240px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            接口项目 ({projects.length})
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProjId(p.id)}
                className={cn(
                  'flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors',
                  selectedProjId === p.id ? 'bg-accent' : 'hover:bg-accent/40'
                )}
              >
                <span className="truncate text-[13px] font-medium text-foreground">{p.name}</span>
                {p.description ? (
                  <span className="line-clamp-2 text-3xs text-muted-foreground">
                    {p.description}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {/* Endpoint list */}
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜路径 / 名称 / Method..."
                className="h-7 pl-8 text-2xs"
              />
            </div>
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
            {endpoints.length === 0 ? (
              <DeliveryEmpty title={loading ? '加载接口清单...' : '暂无接口条目'} />
            ) : (
              endpoints.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => {
                    setSelectedEp(ep)
                    setDebugUrl(`${detail?.baseUrl || ''}${ep.path}`)
                    setDebugResp('')
                  }}
                  className={cn(
                    'flex w-full flex-col gap-1 px-3 py-2 text-left transition-colors',
                    selectedEp?.id === ep.id ? 'bg-accent' : 'hover:bg-accent/40'
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-border px-1 py-px font-mono text-3xs font-semibold text-foreground">
                      {ep.method}
                    </span>
                    <span className="truncate font-mono text-2xs text-foreground">{ep.path}</span>
                  </div>
                  <span className="truncate text-3xs text-muted-foreground">
                    {ep.name || ep.title || ep.summary || '未命名接口'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Endpoint detail + debugger */}
        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {!selectedEp ? (
            <DeliveryEmpty
              title={detail?.name || '选择一个接口查看契约与联调'}
              description={detail?.description}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Network className="size-4 text-muted-foreground" />
                    <span className="rounded border border-border px-1.5 py-0.5 font-mono text-2xs font-semibold">
                      {selectedEp.method}
                    </span>
                    <span className="truncate font-mono text-[13px] font-semibold text-foreground">
                      {selectedEp.path}
                    </span>
                    {selectedEp.status ? <DeliveryStatusPill label={selectedEp.status} /> : null}
                  </div>
                  <p className="mt-1 text-2xs text-muted-foreground">
                    {selectedEp.name || selectedEp.title || selectedEp.summary}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void launchOrcaAgentTask({
                        name: `api-${selectedEp.method.toLowerCase()}`,
                        prompt: `对接并联调接口 ${selectedEp.method} ${selectedEp.path}（${selectedEp.name || selectedEp.title || ''}），所属项目：${detail?.name || ''}`
                      })
                    }
                  >
                    <Sparkles className="size-3.5" />
                    AI 对接此接口
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void copyToClipboard(
                        `curl -X ${selectedEp.method} '${debugUrl || selectedEp.path}'`,
                        '已复制 cURL'
                      )
                    }
                  >
                    <Copy className="size-3.5" />
                    cURL
                  </Button>
                </div>
              </div>

              <DeliverySectionCard title="在线接口调试">
                <div className="flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-center gap-2">
                    <Input
                      value={debugUrl}
                      onChange={(e) => setDebugUrl(e.target.value)}
                      placeholder="完整请求 URL"
                      className="h-8 font-mono text-2xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 shrink-0 gap-1 text-2xs"
                      disabled={debugging}
                      onClick={() => void handleDebugSend()}
                    >
                      <Play className="size-3.5" />
                      {debugging ? '发送中...' : '发送请求'}
                    </Button>
                  </div>
                  {selectedEp.method !== 'GET' ? (
                    <Textarea
                      value={debugBody}
                      onChange={(e) => setDebugBody(e.target.value)}
                      className="min-h-[90px] font-mono text-2xs"
                      placeholder='{"key": "value"}'
                    />
                  ) : null}
                  {debugResp ? (
                    <pre className="scrollbar-sleek max-h-[300px] overflow-auto rounded-md border border-border bg-background p-3 font-mono text-2xs text-foreground">
                      {debugResp}
                    </pre>
                  ) : null}
                </div>
              </DeliverySectionCard>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
