import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, FolderOpen, Layers, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  deliveryGet,
  deliveryMutate,
  openDeliveryExternalUrl,
  openDeliveryLocalPath
} from '../lib/delivery-client'
import { launchOrcaAgentTask, openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { RequirementCreateForm } from './RequirementCreateForm'

type RequirementRecord = {
  id: string
  workspacePath?: string
  headSha?: string
  error?: string
  createdAt?: string
  status?: string
  input?: {
    title?: string
    issueKey?: string
    prdUrl?: string
    requirement?: string
    project?: string
    startDate?: string
    endDate?: string
    repository?: string
    branch?: string
    baseBranch?: string
  }
}

export function RequirementDevView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [records, setRecords] = useState<RequirementRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ records?: RequirementRecord[] }>(
        '/api/agent-runtimes/requirement-development'
      )
      const list = res.records ?? []
      setRecords(list)
      setSelectedId((prev) => prev || list[0]?.id || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取需求开发记录失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const selected = useMemo(
    () => records.find((r) => r.id === selectedId) ?? records[0] ?? null,
    [records, selectedId]
  )

  const handleReconcile = async (id: string): Promise<void> => {
    try {
      await deliveryMutate(`/api/agent-runtimes/requirement-development/${id}/reconcile`, {
        body: {}
      })
      toast.success('已同步最新执行状态')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '同步状态失败')
    }
  }

  const handleDelete = async (id: string): Promise<void> => {
    try {
      await deliveryMutate(`/api/agent-runtimes/requirement-development/${id}/delete`, {
        body: {}
      })
      toast.success('已删除需求记录')
      setSelectedId('')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="需求开发"
        subtitle="阶段化需求开发台账、交付进度对账，并支持一键切入隔离 Worktree 与 Agent 实施"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() => setCreating((v) => !v)}
          >
            <Plus className="size-3.5" />
            {creating ? '返回台账列表' : '发起需求开发'}
          </Button>
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            需求开发记录 ({records.length})
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
            {loading && records.length === 0 ? (
              <DeliveryEmpty loading title="读取需求记录..." />
            ) : records.length === 0 ? (
              <DeliveryEmpty title="暂无需求开发记录" />
            ) : (
              records.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    setCreating(false)
                    setSelectedId(rec.id)
                  }}
                  className={cn(
                    'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors',
                    !creating && selected?.id === rec.id ? 'bg-accent' : 'hover:bg-accent/40'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-3xs font-semibold text-foreground">
                      {rec.input?.issueKey || rec.input?.project || 'REQ'}
                    </span>
                    <DeliveryStatusPill
                      label={rec.status || 'unknown'}
                      tone={
                        rec.status === 'completed'
                          ? 'success'
                          : rec.status === 'failed'
                            ? 'danger'
                            : 'active'
                      }
                    />
                  </div>
                  <p className="line-clamp-2 text-[13px] font-medium text-foreground">
                    {rec.input?.title || rec.id}
                  </p>
                  <p className="truncate font-mono text-3xs text-muted-foreground">
                    {rec.workspacePath?.split('/').pop() || rec.createdAt?.slice(0, 10)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {creating ? (
            <RequirementCreateForm
              onCancel={() => setCreating(false)}
              onDone={() => setCreating(false)}
            />
          ) : !selected ? (
            <DeliveryEmpty title="选择一条需求开发记录查看详情" />
          ) : (
            <div className="mx-auto flex max-w-4xl flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {selected.input?.issueKey ? (
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {selected.input.issueKey}
                      </span>
                    ) : null}
                    <DeliveryStatusPill
                      label={selected.status || 'started'}
                      tone={
                        selected.status === 'completed'
                          ? 'success'
                          : selected.status === 'failed'
                            ? 'danger'
                            : 'active'
                      }
                    />
                  </div>
                  <h2 className="mt-1 text-[15px] font-semibold text-foreground">
                    {selected.input?.title || selected.id}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.workspacePath ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      onClick={() =>
                        void openProjectInOrcaWorkspace(
                          selected.workspacePath!,
                          selected.input?.issueKey || selected.input?.title
                        )
                      }
                    >
                      <Layers className="size-3.5" />
                      在工作区打开 Worktree
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void launchOrcaAgentTask({
                        name: (selected.input?.issueKey || 'req-dev').toLowerCase(),
                        prompt: `继续推进需求开发：${selected.input?.title || selected.id}\n工作区：${selected.workspacePath || ''}`,
                        repoPath: selected.workspacePath,
                        jiraKey: selected.input?.issueKey,
                        jiraTitle: selected.input?.title
                      })
                    }
                  >
                    <Sparkles className="size-3.5" />
                    启动 Agent 接续
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => void handleReconcile(selected.id)}
                  >
                    <RefreshCw className="size-3.5" />
                    刷新对账
                  </Button>
                  {selected.workspacePath ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => void openDeliveryLocalPath(selected.workspacePath!)}
                      title="Finder 打开工作区"
                    >
                      <FolderOpen className="size-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void handleDelete(selected.id)}
                    title="删除记录"
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </div>

              {selected.error ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 font-mono text-2xs text-destructive">
                  {selected.error}
                </div>
              ) : null}

              <DeliverySectionCard title="执行上下文与隔离边界">
                <DeliveryKeyValueRow
                  label="工作区目录"
                  value={selected.workspacePath || '未分配'}
                  mono
                />
                <DeliveryKeyValueRow
                  label="目标仓库"
                  value={selected.input?.repository || '—'}
                  mono
                />
                <DeliveryKeyValueRow
                  label="分支 / Head SHA"
                  value={`${selected.input?.branch || selected.input?.baseBranch || '—'} · ${selected.headSha?.slice(0, 10) || '—'}`}
                  mono
                />
                <DeliveryKeyValueRow
                  label="计划排期"
                  value={
                    selected.input?.startDate || selected.input?.endDate
                      ? `${selected.input?.startDate || '?'} → ${selected.input?.endDate || '?'}`
                      : '未设置'
                  }
                  mono
                />
                {selected.input?.prdUrl ? (
                  <DeliveryKeyValueRow
                    label="PRD 链接"
                    value={
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 underline hover:text-foreground"
                        onClick={() => void openDeliveryExternalUrl(selected.input!.prdUrl!)}
                      >
                        打开文档
                        <ExternalLink className="size-3" />
                      </button>
                    }
                  />
                ) : null}
              </DeliverySectionCard>

              {selected.input?.requirement ? (
                <DeliverySectionCard title="需求原文">
                  <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
                    {selected.input.requirement}
                  </pre>
                </DeliverySectionCard>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
