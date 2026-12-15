import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Download,
  FolderOpen,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate, openDeliveryLocalPath } from '../lib/delivery-client'
import { launchOrcaAgentTask, openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { RequirementCreateForm } from './RequirementCreateForm'
import { RequirementMetaCard } from './requirement/RequirementMetaCard'
import { RequirementStageProgressCard } from './requirement/RequirementStageProgressCard'

type StageEntry = { status: string; evidence?: string }
type RequirementRecord = {
  id: string
  workspacePath?: string
  headSha?: string
  runId?: string
  error?: string
  createdAt?: string
  status?: string
  runStatus?: string
  progress?: {
    revision: number
    issueKeys?: string[]
    stages?: Record<string, StageEntry>
  }
  input?: {
    title?: string
    issueKey?: string
    prdUrl?: string
    requirement?: string
    project?: string
    fixVersion?: string
    assignee?: string
    startDate?: string
    endDate?: string
    repository?: string
    parentDirectory?: string
    branch?: string
    confluenceParentUrl?: string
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
      setSelectedId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0]?.id || ''))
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

  const handleReconcile = async (rec: RequirementRecord): Promise<void> => {
    if (rec.status !== 'uncertain') {
      toast.info('当前记录状态明确，无需核对')
      return
    }
    const started = window.confirm(
      '该需求记录状态待核对：\n点击「确定」标为已启动，点击「取消」标为未启动。'
    )
    try {
      await deliveryMutate(
        `/api/agent-runtimes/requirement-development/${encodeURIComponent(rec.id)}/reconcile`,
        {
          body: {
            outcome: started ? 'started' : 'not_started',
            ...(rec.runId ? { runId: rec.runId } : {}),
            note: '',
            authorization: 'reconcile-uncertain-requirement'
          },
          confirmed: true
        }
      )
      toast.success('已同步最新执行状态')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '核对状态失败')
    }
  }

  const handleImportProgress = async (rec: RequirementRecord): Promise<void> => {
    if (!rec.runId) {
      toast.info('当前记录尚未关联 Agent Run，无法导入阶段报告')
      return
    }
    try {
      await deliveryMutate(
        `/api/agent-runtimes/requirement-development/${encodeURIComponent(rec.id)}/progress/import`,
        {
          body: {
            runId: rec.runId,
            expectedRevision: rec.progress?.revision ?? 0,
            authorization: 'import-requirement-progress'
          },
          confirmed: true
        }
      )
      toast.success('已从最新 Agent 交付报告导入 6 阶段进度')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '导入阶段进度失败')
    }
  }

  const handleDelete = async (rec: RequirementRecord): Promise<void> => {
    if (
      ['preparing', 'starting'].includes(rec.status || '') ||
      ['queued', 'running'].includes(rec.runStatus || '')
    ) {
      toast.error('当前需求正在运行中，请待结束后再删除')
      return
    }
    if (!window.confirm(`确认删除需求开发记录「${rec.input?.title || rec.id}」？`)) {
      return
    }
    try {
      await deliveryMutate(
        `/api/agent-runtimes/requirement-development/${encodeURIComponent(rec.id)}/delete`,
        { body: {}, confirmed: true }
      )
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
        subtitle="6 阶段需求开发台账、交付报告进度导入与隔离 feature Worktree 管理"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() => setCreating((v) => !v)}
          >
            {creating ? <ArrowLeft className="size-3.5" /> : <Plus className="size-3.5" />}
            {creating ? '返回台账列表' : '发起需求开发'}
          </Button>
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            需求开发记录 ({records.length})
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {loading && records.length === 0 ? (
              <DeliveryEmpty loading title="读取需求记录..." />
            ) : records.length === 0 ? (
              <DeliveryEmpty title="暂无需求开发记录" />
            ) : (
              records.map((rec) => {
                const effStatus = rec.runStatus || rec.status || 'started'
                return (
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
                        label={effStatus}
                        tone={
                          effStatus === 'completed'
                            ? 'success'
                            : effStatus === 'failed'
                              ? 'danger'
                              : effStatus === 'uncertain'
                                ? 'warning'
                                : 'active'
                        }
                      />
                    </div>
                    <p className="line-clamp-2 text-[13px] font-medium text-foreground">
                      {rec.input?.title || rec.id}
                    </p>
                    <p className="truncate font-mono text-3xs text-muted-foreground">
                      {rec.input?.branch || rec.workspacePath?.split('/').pop()}
                    </p>
                  </button>
                )
              })
            )}
          </div>
        </div>

        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {creating ? (
            <RequirementCreateForm
              onCancel={() => setCreating(false)}
              onDone={(createdId) => {
                setCreating(false)
                void load().then(() => {
                  if (createdId) {
                    setSelectedId(createdId)
                  }
                })
              }}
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
                    {(() => {
                      const detailStatus = selected.runStatus || selected.status || 'started'
                      return (
                        <DeliveryStatusPill
                          label={detailStatus}
                          tone={
                            detailStatus === 'completed'
                              ? 'success'
                              : detailStatus === 'failed'
                                ? 'danger'
                                : detailStatus === 'uncertain'
                                  ? 'warning'
                                  : 'active'
                          }
                        />
                      )
                    })()}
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
                      打开 Worktree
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
                    Agent 接续
                  </Button>
                  {selected.runId ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 text-2xs"
                      onClick={() => void handleImportProgress(selected)}
                    >
                      <Download className="size-3.5" />
                      导入进度
                    </Button>
                  ) : null}
                  {selected.status === 'uncertain' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 border-amber-500/40 text-2xs text-amber-700 dark:text-amber-400"
                      onClick={() => void handleReconcile(selected)}
                    >
                      <RefreshCw className="size-3.5" />
                      核对状态
                    </Button>
                  ) : null}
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
                    onClick={() => void handleDelete(selected)}
                    title="删除记录"
                  >
                    <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              </div>

              {selected.error ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 font-mono text-2xs text-destructive">
                  {selected.error}
                </div>
              ) : null}

              {selected.progress?.stages ? (
                <RequirementStageProgressCard
                  revision={selected.progress.revision}
                  stages={selected.progress.stages}
                />
              ) : null}

              <RequirementMetaCard
                workspacePath={selected.workspacePath}
                headSha={selected.headSha}
                input={selected.input}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
