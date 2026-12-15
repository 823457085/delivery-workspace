import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Download, Network, Plus, Settings, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { copyToClipboard, launchOrcaAgentTask } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { InterfaceContractCard } from './interface-center/InterfaceContractCard'
import {
  ApifoxConnectModal,
  CreateInterfaceProjectModal
} from './interface-center/InterfaceCenterModals'
import {
  InterfaceDebuggerPane,
  type ApiOperationDetail
} from './interface-center/InterfaceDebuggerPane'
import {
  InterfaceOperationSidebar,
  type ApiOperation,
  type ApiProject
} from './interface-center/InterfaceOperationSidebar'

type ApiProjectDetailRes = { project: ApiProject; operations: ApiOperation[] }

export function InterfaceCenterView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<ApiProject[]>([])
  const [selectedProjId, setSelectedProjId] = useState('')
  const [projectDetail, setProjectDetail] = useState<ApiProjectDetailRes | null>(null)
  const [selectedTag, setSelectedTag] = useState('ALL')
  const [methodFilter, setMethodFilter] = useState('ALL')
  const [query, setQuery] = useState('')
  const [selectedOp, setSelectedOp] = useState<ApiOperation | null>(null)
  const [opDetail, setOpDetail] = useState<ApiOperationDetail | null>(null)
  const [opLoading, setOpLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [apifoxOpen, setApifoxOpen] = useState(false)
  const [apifoxConnected, setApifoxConnected] = useState(false)
  const [modalSaving, setModalSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [res, apifox] = await Promise.all([
        deliveryGet<{ projects?: ApiProject[] }>('/api/interface-center'),
        deliveryGet<{ configured?: boolean; connected?: boolean }>(
          '/api/interface-center/apifox'
        ).catch(() => ({
          configured: false,
          connected: false
        }))
      ])
      const list = res.projects ?? []
      setProjects(list)
      setApifoxConnected(Boolean(apifox.configured ?? apifox.connected))
      setSelectedProjId((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || ''
      )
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
      setProjectDetail(null)
      setSelectedOp(null)
      return
    }
    let cancelled = false
    void deliveryGet<ApiProjectDetailRes>(
      `/api/interface-center/projects/${encodeURIComponent(selectedProjId)}`
    )
      .then((res) => {
        if (!cancelled) {
          setProjectDetail(res)
          setSelectedTag('ALL')
          setMethodFilter('ALL')
          setSelectedOp(res.operations?.[0] ?? null)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : '读取项目接口列表失败')
          setProjectDetail(null)
          setSelectedOp(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedProjId])

  useEffect(() => {
    if (!selectedProjId || !selectedOp) {
      setOpDetail(null)
      return
    }
    let cancelled = false
    setOpLoading(true)
    void deliveryGet<ApiOperationDetail>(
      `/api/interface-center/projects/${encodeURIComponent(selectedProjId)}/operation?key=${encodeURIComponent(selectedOp.key)}`
    )
      .then((res) => {
        if (!cancelled) {
          setOpDetail(res)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOpDetail(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOpLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedProjId, selectedOp])

  const operations = useMemo(() => {
    const raw = projectDetail?.operations ?? []
    const q = query.trim().toLowerCase()
    return raw.filter((op) => {
      if (selectedTag !== 'ALL' && !op.tags.includes(selectedTag)) {
        return false
      }
      if (methodFilter !== 'ALL' && op.method.toUpperCase() !== methodFilter) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        op.path.toLowerCase().includes(q) ||
        op.summary.toLowerCase().includes(q) ||
        op.method.toLowerCase().includes(q) ||
        op.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [projectDetail, selectedTag, methodFilter, query])

  const handleExportOpenApi = async (): Promise<void> => {
    if (!selectedProjId) {
      return
    }
    try {
      const doc = await deliveryGet<unknown>(
        `/api/interface-center/projects/${encodeURIComponent(selectedProjId)}/export`
      )
      const text = typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2)
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${projectDetail?.project.name || selectedProjId}-openapi.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('已导出 OpenAPI 文档')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '导出失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="接口联调中心"
        subtitle={`共 ${projects.length} 个 OpenAPI / BFF / Apifox 接口项目，支持契约解析、在线联调与 AI 代码生成`}
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => setApifoxOpen(true)}
            >
              <Settings className="size-3" />
              Apifox {apifoxConnected ? '✓' : ''}
            </Button>
            {selectedProjId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-2xs"
                onClick={() => void handleExportOpenApi()}
              >
                <Download className="size-3" />
                导出 OpenAPI
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-3.5" />
              新建项目
            </Button>
          </>
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <InterfaceOperationSidebar
          projects={projects}
          selectedProjId={selectedProjId}
          groups={projectDetail?.project.groups ?? []}
          operations={operations}
          selectedOpKey={selectedOp?.key}
          selectedTag={selectedTag}
          methodFilter={methodFilter}
          query={query}
          loading={loading}
          onSelectProject={setSelectedProjId}
          onChangeQuery={setQuery}
          onChangeMethod={setMethodFilter}
          onChangeTag={setSelectedTag}
          onSelectOp={setSelectedOp}
        />

        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {!selectedOp ? (
            <DeliveryEmpty
              title={projectDetail?.project.name || '选择一个接口查看 OpenAPI 契约与在线联调'}
              description={projectDetail?.project.description}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Network className="size-4 text-muted-foreground" />
                    <span className="rounded border border-border px-1.5 py-0.5 font-mono text-2xs font-semibold">
                      {selectedOp.method.toUpperCase()}
                    </span>
                    <span className="truncate font-mono text-[13px] font-semibold text-foreground">
                      {selectedOp.path}
                    </span>
                    {selectedOp.deprecated ? (
                      <DeliveryStatusPill label="已废弃" tone="warning" />
                    ) : null}
                  </div>
                  <p className="mt-1 text-2xs text-muted-foreground">
                    {selectedOp.summary || selectedOp.description}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void launchOrcaAgentTask({
                        name: `api-${selectedOp.method.toLowerCase()}`,
                        prompt: `对接并联调接口 ${selectedOp.method.toUpperCase()} ${selectedOp.path}（${selectedOp.summary}），所属项目：${projectDetail?.project.name || ''}`
                      })
                    }
                  >
                    <Sparkles className="size-3.5" />
                    AI 对接
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void copyToClipboard(
                        `curl -X ${selectedOp.method.toUpperCase()} '${selectedOp.path}'`,
                        '已复制 cURL'
                      )
                    }
                  >
                    <Copy className="size-3.5" />
                    cURL
                  </Button>
                </div>
              </div>

              <InterfaceContractCard loading={opLoading} detail={opDetail} />

              <InterfaceDebuggerPane
                projectId={selectedProjId}
                operation={selectedOp}
                detail={opDetail}
              />
            </div>
          )}
        </div>
      </div>

      {createOpen ? (
        <CreateInterfaceProjectModal
          saving={modalSaving}
          onClose={() => setCreateOpen(false)}
          onSubmit={async (payload) => {
            setModalSaving(true)
            try {
              const created = await deliveryMutate<ApiProject>('/api/interface-center/projects', {
                body: payload,
                confirmed: true
              })
              setCreateOpen(false)
              toast.success('接口项目已创建')
              await load()
              if (created?.id) {
                setSelectedProjId(created.id)
              }
            } catch (error) {
              toast.error(error instanceof Error ? error.message : '创建项目失败')
            } finally {
              setModalSaving(false)
            }
          }}
        />
      ) : null}

      {apifoxOpen ? (
        <ApifoxConnectModal
          connected={apifoxConnected}
          saving={modalSaving}
          onClose={() => setApifoxOpen(false)}
          onConnect={async (token) => {
            setModalSaving(true)
            try {
              await deliveryMutate('/api/interface-center/apifox/connect', {
                body: { token },
                confirmed: true
              })
              setApifoxOpen(false)
              toast.success('Apifox 已连接')
              await load()
            } catch (error) {
              toast.error(error instanceof Error ? error.message : '连接 Apifox 失败')
            } finally {
              setModalSaving(false)
            }
          }}
          onDisconnect={async () => {
            setModalSaving(true)
            try {
              await deliveryMutate('/api/interface-center/apifox/disconnect', {
                body: {},
                confirmed: true
              })
              setApifoxOpen(false)
              toast.success('已断开 Apifox 连接')
              await load()
            } catch (error) {
              toast.error(error instanceof Error ? error.message : '断开失败')
            } finally {
              setModalSaving(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}
