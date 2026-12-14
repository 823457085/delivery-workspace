import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, Calendar, ExternalLink, List, RefreshCw, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import { launchOrcaAgentTask } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

type JiraIssue = {
  key: string
  url: string
  summary: string
  description?: string
  status: string
  statusCategory: string
  issueType: string
  priority: string
  project: string
  projectName: string
  assignee: string
  reporter?: string
  fixVersions?: string[]
  startDate?: string | null
  endDate?: string | null
  dueDate?: string | null
  subtasks?: { key: string; summary?: string; status: string; statusCategory: string }[]
}

export function JiraTasksView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [refreshingRemote, setRefreshingRemote] = useState(false)
  const [issues, setIssues] = useState<JiraIssue[]>([])
  const [mode, setMode] = useState<'list' | 'calendar' | 'stats'>('list')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedKey, setSelectedKey] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ issues?: JiraIssue[] }>('/api/source/issues')
      const list = res.issues ?? []
      setIssues(list)
      setSelectedKey((prev) => prev || list[0]?.key || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Jira 任务失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleSyncRemote = async (): Promise<void> => {
    setRefreshingRemote(true)
    try {
      await deliveryMutate('/api/source/refresh', { body: {} })
      toast.success('已同步远端 Jira 任务')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '同步远端 Jira 失败')
    } finally {
      setRefreshingRemote(false)
    }
  }

  const statuses = useMemo(
    () => Array.from(new Set(issues.map((i) => i.status).filter(Boolean))),
    [issues]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return issues.filter((issue) => {
      if (statusFilter !== 'all' && issue.status !== statusFilter) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        issue.key.toLowerCase().includes(q) ||
        issue.summary.toLowerCase().includes(q) ||
        issue.projectName.toLowerCase().includes(q) ||
        issue.assignee.toLowerCase().includes(q)
      )
    })
  }, [issues, query, statusFilter])

  const selected = useMemo(
    () => issues.find((i) => i.key === selectedKey) ?? filtered[0] ?? null,
    [filtered, issues, selectedKey]
  )

  const statsByProject = useMemo(() => {
    const map = new Map<string, number>()
    for (const issue of issues) {
      const k = issue.projectName || issue.project || '未分类'
      map.set(k, (map.get(k) ?? 0) + 1)
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [issues])

  const statsByStatus = useMemo(() => {
    const map = new Map<string, number>()
    for (const issue of issues) {
      const k = issue.status || '未知'
      map.set(k, (map.get(k) ?? 0) + 1)
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [issues])

  const scheduledIssues = useMemo(
    () =>
      [...filtered].sort((a, b) =>
        (a.startDate || a.dueDate || '9999').localeCompare(b.startDate || b.dueDate || '9999')
      ),
    [filtered]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="Jira 任务 · 日历与统计"
        subtitle={`当前共 ${issues.length} 个任务，支持列表、排期视图与统计分析，一键带入 AI 工作区开工`}
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            disabled={refreshingRemote}
            onClick={() => void handleSyncRemote()}
          >
            <RefreshCw className={cn('size-3.5', refreshingRemote && 'animate-spin')} />
            同步远端 Jira
          </Button>
        }
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2">
        <div className="flex items-center gap-1">
          {(
            [
              ['list', '列表视图', List],
              ['calendar', '排期日历', Calendar],
              ['stats', '统计分布', BarChart3]
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
                mode === id
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/50'
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-[220px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜 Key / 标题 / 负责人..."
              className="h-7 pl-8 text-2xs"
            />
          </div>
          <T3Select
            value={statusFilter}
            onValueChange={setStatusFilter}
            variant="compact"
            searchable={false}
            align="end"
            options={[
              { value: 'all', label: '全部状态' },
              ...statuses.map((st) => ({ value: st, label: st }))
            ]}
            className="w-[128px]"
          />
        </div>
      </div>

      {mode === 'stats' ? (
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <DeliverySectionCard title="按项目分布" meta={`${statsByProject.length} 个项目`}>
              {statsByProject.map(([name, count]) => (
                <DeliveryKeyValueRow key={name} label={name} value={`${count} 项`} mono />
              ))}
            </DeliverySectionCard>
            <DeliverySectionCard title="按状态分布" meta={`${statsByStatus.length} 种状态`}>
              {statsByStatus.map(([name, count]) => (
                <DeliveryKeyValueRow key={name} label={name} value={`${count} 项`} mono />
              ))}
            </DeliverySectionCard>
          </div>
        </div>
      ) : mode === 'calendar' ? (
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
          <DeliverySectionCard title="任务排期时间轴" meta={`${scheduledIssues.length} 项`}>
            <div className="divide-y divide-border/70">
              {scheduledIssues.map((issue) => (
                <div
                  key={issue.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40"
                >
                  <div className="w-[180px] shrink-0 font-mono text-2xs text-muted-foreground">
                    {issue.startDate || issue.dueDate || '未排期'}
                    {issue.endDate ? ` → ${issue.endDate}` : ''}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {issue.key}
                      </span>
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {issue.summary}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <DeliveryStatusPill label={issue.status} />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-6 gap-1 px-2 text-3xs"
                      onClick={() =>
                        void launchOrcaAgentTask({
                          name: issue.key.toLowerCase(),
                          prompt: `完成 Jira 任务 ${issue.key}：${issue.summary}\n${issue.description || ''}`,
                          jiraKey: issue.key,
                          jiraTitle: issue.summary,
                          jiraUrl: issue.url
                        })
                      }
                    >
                      <Sparkles className="size-3" />
                      AI 开工
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </DeliverySectionCard>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex w-[360px] shrink-0 flex-col border-r border-border bg-background">
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
              {loading && issues.length === 0 ? (
                <DeliveryEmpty loading title="读取 Jira 任务..." />
              ) : filtered.length === 0 ? (
                <DeliveryEmpty title="没有匹配的 Jira 任务" />
              ) : (
                filtered.map((issue) => (
                  <button
                    key={issue.key}
                    type="button"
                    onClick={() => setSelectedKey(issue.key)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition-colors',
                      selected?.key === issue.key ? 'bg-accent' : 'hover:bg-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {issue.key}
                      </span>
                      <DeliveryStatusPill
                        label={issue.status}
                        tone={issue.statusCategory === '完成' ? 'success' : 'active'}
                      />
                    </div>
                    <p className="line-clamp-2 text-[13px] font-medium text-foreground">
                      {issue.summary}
                    </p>
                    <div className="flex items-center justify-between font-mono text-3xs text-muted-foreground">
                      <span>{issue.projectName}</span>
                      <span>{issue.priority}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
            {!selected ? (
              <DeliveryEmpty title="选择一个 Jira 任务查看完整上下文" />
            ) : (
              <div className="mx-auto flex max-w-4xl flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {selected.key}
                      </span>
                      <DeliveryStatusPill label={selected.status} tone="active" />
                      <span className="text-3xs text-muted-foreground">
                        {selected.issueType} · {selected.priority}
                      </span>
                    </div>
                    <h2 className="mt-1 text-[15px] font-semibold text-foreground">
                      {selected.summary}
                    </h2>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      onClick={() =>
                        void launchOrcaAgentTask({
                          name: selected.key.toLowerCase(),
                          prompt: `实现 Jira 任务 ${selected.key}：${selected.summary}\n链接：${selected.url}\n\n${selected.description || ''}`,
                          jiraKey: selected.key,
                          jiraTitle: selected.summary,
                          jiraUrl: selected.url
                        })
                      }
                    >
                      <Sparkles className="size-3.5" />
                      用 Orca Agent 开工
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 text-2xs"
                      onClick={() => void openDeliveryExternalUrl(selected.url)}
                    >
                      <ExternalLink className="size-3.5" />
                      打开 Jira
                    </Button>
                  </div>
                </div>

                <DeliverySectionCard title="任务元数据">
                  <DeliveryKeyValueRow label="所属项目" value={selected.projectName} />
                  <DeliveryKeyValueRow label="经办人" value={selected.assignee || '未指派'} />
                  <DeliveryKeyValueRow
                    label="排期"
                    value={
                      selected.startDate || selected.endDate
                        ? `${selected.startDate || '?'} → ${selected.endDate || '?'}`
                        : '未设置'
                    }
                    mono
                  />
                  <DeliveryKeyValueRow
                    label="版本"
                    value={selected.fixVersions?.join(', ') || '—'}
                    mono
                  />
                </DeliverySectionCard>

                {selected.subtasks && selected.subtasks.length > 0 ? (
                  <DeliverySectionCard title="子任务" meta={`${selected.subtasks.length}`}>
                    <div className="divide-y divide-border/60">
                      {selected.subtasks.map((st) => (
                        <div
                          key={st.key}
                          className="flex items-center justify-between gap-2 px-3.5 py-2 text-2xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-mono font-semibold text-foreground">
                              {st.key}
                            </span>
                            <span className="truncate text-foreground">{st.summary}</span>
                          </div>
                          <DeliveryStatusPill label={st.status} />
                        </div>
                      ))}
                    </div>
                  </DeliverySectionCard>
                ) : null}

                {selected.description ? (
                  <DeliverySectionCard title="详细描述">
                    <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
                      {selected.description}
                    </pre>
                  </DeliverySectionCard>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
