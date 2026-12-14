import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bug,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  RefreshCw,
  Search,
  Sparkles
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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

type JiraFixRecord = {
  id: string
  workspacePath?: string
  headSha?: string
  runId?: string
  error?: string
  status?: string
  createdAt?: string
  issue?: {
    key: string
    url?: string
    summary: string
    status?: string
    priority?: string
    projectName?: string
    assignee?: string
    description?: string
  }
  config?: {
    repositoryPath?: string
    baseBranch?: string
    featureBranch?: string
  }
}

type ResolvedJiraFix = {
  issue?: {
    key: string
    summary: string
    url?: string
    status?: string
    priority?: string
    projectName?: string
    description?: string
  }
  suggestedBranch?: string
  repositoryPath?: string
  baseBranch?: string
}

export function JiraFixView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [records, setRecords] = useState<JiraFixRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [issueInput, setIssueInput] = useState('')
  const [resolving, setResolving] = useState(false)
  const [resolved, setResolved] = useState<ResolvedJiraFix | null>(null)
  const [handoffDraft, setHandoffDraft] = useState<string>('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ records?: JiraFixRecord[] }>('/api/agent-runtimes/jira-fix')
      const list = res.records ?? []
      setRecords(list)
      setSelectedId((prev) => prev || list[0]?.id || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Jira 修复记录失败')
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

  const handleResolve = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    const key = issueInput.trim()
    if (!key || resolving) {
      return
    }
    setResolving(true)
    try {
      const data = await deliveryMutate<ResolvedJiraFix>('/api/agent-runtimes/jira-fix/resolve', {
        body: { issueKey: key },
        confirmed: true
      })
      setResolved(data)
      toast.success(`已解析 Jira 缺陷：${data.issue?.key || key}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '解析 Jira 失败')
    } finally {
      setResolving(false)
    }
  }

  const handleGenerateHandoff = async (id: string): Promise<void> => {
    try {
      const res = await deliveryMutate<{ comment?: string; draft?: string; text?: string }>(
        `/api/agent-runtimes/jira-fix/${id}/handoff/draft`,
        { body: {} }
      )
      setHandoffDraft(res.comment || res.draft || res.text || JSON.stringify(res, null, 2))
      toast.success('已生成 Jira 交接草稿')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '生成交接草稿失败')
    }
  }

  const handleReconcile = async (id: string): Promise<void> => {
    try {
      await deliveryMutate(`/api/agent-runtimes/jira-fix/${id}/reconcile`, { body: {} })
      toast.success('已同步修复状态')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '同步失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="Jira 缺陷修复"
        subtitle="输入 Jira Key 或链接自动解析缺陷与仓库配置，直接用隔离 Worktree 修复并生成交接草稿"
        onRefresh={() => void load()}
        refreshing={loading}
      />

      {/* Quick Jira Key Resolver Bar */}
      <form
        onSubmit={(e) => void handleResolve(e)}
        className="flex flex-wrap items-center gap-2 border-b border-border bg-card/50 px-5 py-2.5"
      >
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={issueInput}
            onChange={(e) => setIssueInput(e.target.value)}
            placeholder="粘贴 Jira Key（如 TEST-4378 / APEX-797）或 Jira 链接..."
            className="h-8 pl-8 font-mono text-2xs"
          />
        </div>
        <Button type="submit" size="sm" className="h-8 gap-1.5 text-2xs" disabled={resolving}>
          <Bug className="size-3.5" />
          {resolving ? '解析中...' : '解析缺陷并准备修复'}
        </Button>
      </form>

      {resolved?.issue ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-accent/35 px-5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-2xs font-semibold text-foreground">
                {resolved.issue.key}
              </span>
              {resolved.issue.status ? <DeliveryStatusPill label={resolved.issue.status} /> : null}
              <span className="truncate text-[13px] font-medium text-foreground">
                {resolved.issue.summary}
              </span>
            </div>
            {resolved.repositoryPath ? (
              <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                匹配仓库：{resolved.repositoryPath} · 基准分支：{resolved.baseBranch || 'default'}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() =>
              void launchOrcaAgentTask({
                name: resolved.issue!.key.toLowerCase(),
                prompt: `修复 Jira 缺陷 ${resolved.issue!.key}：${resolved.issue!.summary}\n链接：${resolved.issue!.url || ''}\n\n${resolved.issue!.description || ''}`,
                repoPath: resolved.repositoryPath,
                baseBranch: resolved.baseBranch,
                jiraKey: resolved.issue!.key,
                jiraTitle: resolved.issue!.summary,
                jiraUrl: resolved.issue!.url
              })
            }
          >
            <Sparkles className="size-3.5" />
            立即在隔离 Worktree 修复
          </Button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            修复工作区记录 ({records.length})
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
            {loading && records.length === 0 ? (
              <DeliveryEmpty loading title="加载修复记录..." />
            ) : records.length === 0 ? (
              <DeliveryEmpty title="暂无 Jira 修复记录" />
            ) : (
              records.map((rec) => {
                const active = selected?.id === rec.id
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(rec.id)
                      setHandoffDraft('')
                    }}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors',
                      active ? 'bg-accent' : 'hover:bg-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {rec.issue?.key || rec.id.slice(0, 8)}
                      </span>
                      <DeliveryStatusPill
                        label={rec.status || 'started'}
                        tone={
                          rec.status === 'completed'
                            ? 'success'
                            : rec.status === 'failed'
                              ? 'danger'
                              : 'active'
                        }
                      />
                    </div>
                    <p className="line-clamp-2 text-[13px] text-foreground">
                      {rec.issue?.summary || '无标题'}
                    </p>
                    <p className="truncate font-mono text-3xs text-muted-foreground">
                      {rec.workspacePath?.split('/').pop()}
                    </p>
                  </button>
                )
              })
            )}
          </div>
        </div>

        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {!selected ? (
            <DeliveryEmpty title="选择一条缺陷修复记录查看详情" />
          ) : (
            <div className="mx-auto flex max-w-4xl flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-2xs font-semibold text-foreground">
                      {selected.issue?.key}
                    </span>
                    <DeliveryStatusPill label={selected.status || 'started'} tone="active" />
                    {selected.issue?.priority ? (
                      <span className="font-mono text-3xs text-muted-foreground">
                        {selected.issue.priority}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-1 text-[15px] font-semibold text-foreground">
                    {selected.issue?.summary}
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
                          selected.issue?.key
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
                    onClick={() => void handleGenerateHandoff(selected.id)}
                  >
                    <FileText className="size-3.5" />
                    生成交接草稿
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => void handleReconcile(selected.id)}
                  >
                    <RefreshCw className="size-3.5" />
                    对账状态
                  </Button>
                  {selected.workspacePath ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => void openDeliveryLocalPath(selected.workspacePath!)}
                    >
                      <FolderOpen className="size-3.5" />
                    </Button>
                  ) : null}
                  {selected.issue?.url ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => void openDeliveryExternalUrl(selected.issue!.url!)}
                    >
                      <ExternalLink className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>

              <DeliverySectionCard title="修复工作区信息">
                <DeliveryKeyValueRow
                  label="独立工作区"
                  value={selected.workspacePath || '—'}
                  mono
                />
                <DeliveryKeyValueRow label="Head SHA" value={selected.headSha || '—'} mono />
                <DeliveryKeyValueRow label="所属项目" value={selected.issue?.projectName || '—'} />
                <DeliveryKeyValueRow label="经办人" value={selected.issue?.assignee || '—'} />
              </DeliverySectionCard>

              {handoffDraft ? (
                <DeliverySectionCard title="生成的 Jira 交接草稿">
                  <pre className="whitespace-pre-wrap p-3.5 font-mono text-2xs leading-relaxed text-foreground">
                    {handoffDraft}
                  </pre>
                </DeliverySectionCard>
              ) : null}

              {selected.issue?.description ? (
                <DeliverySectionCard title="缺陷描述">
                  <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
                    {selected.issue.description}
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
