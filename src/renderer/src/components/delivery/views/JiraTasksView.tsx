import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, Calendar, List, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { deliveryGet } from '../lib/delivery-client'
import { launchOrcaAgentTask } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { JiraIssueDetailPane, type JiraListIssue } from './jira/JiraIssueDetailPane'

function isDoneIssue(issue: JiraListIssue): boolean {
  return issue.statusCategory === '完成' || issue.statusCategory === 'Done'
}

export function JiraTasksView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [issues, setIssues] = useState<JiraListIssue[]>([])
  const [includeDone, setIncludeDone] = useState(false)
  const [mode, setMode] = useState<'list' | 'calendar' | 'stats'>('list')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedKey, setSelectedKey] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        allTime: 'true',
        includeSubtasks: 'true',
        includeDone: String(includeDone),
        maxResults: '500'
      })
      const res = await deliveryGet<{ issues?: JiraListIssue[] }>(
        `/api/source/issues?${qs.toString()}`
      )
      const list = res.issues ?? []
      setIssues(list)
      setSelectedKey((prev) =>
        prev && list.some((i) => i.key === prev) ? prev : list[0]?.key || ''
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Jira 任务失败')
    } finally {
      setLoading(false)
    }
  }, [includeDone])

  useEffect(() => {
    void load()
  }, [load, liveTick])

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
        (issue.key || '').toLowerCase().includes(q) ||
        (issue.summary || '').toLowerCase().includes(q) ||
        (issue.projectName || '').toLowerCase().includes(q) ||
        (issue.assignee || '').toLowerCase().includes(q)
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
        subtitle={`当前共 ${issues.length} 个任务，支持实时状态流转、评论互动、排期时间轴与统计分析`}
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 py-1 text-2xs text-muted-foreground hover:text-foreground">
            <input
              type="checkbox"
              checked={includeDone}
              onChange={(e) => setIncludeDone(e.target.checked)}
              className="size-3 accent-foreground"
            />
            包含已完成
          </label>
        }
      />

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
              className="h-7 pl-8 text-2xs md:text-2xs"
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
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(issue.key)
                        setMode('list')
                      }}
                      className="flex min-w-0 max-w-full items-center gap-2 text-left hover:underline"
                    >
                      <span className="shrink-0 font-mono text-2xs font-semibold text-foreground">
                        {issue.key}
                      </span>
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {issue.summary}
                      </span>
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <DeliveryStatusPill
                      label={issue.status}
                      tone={isDoneIssue(issue) ? 'success' : 'active'}
                    />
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
            <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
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
                        tone={isDoneIssue(issue) ? 'success' : 'active'}
                      />
                    </div>
                    <p className="line-clamp-2 text-[13px] font-medium text-foreground">
                      {issue.summary}
                    </p>
                    <div className="flex items-center justify-between gap-2 font-mono text-3xs text-muted-foreground">
                      <span className="truncate">{issue.projectName}</span>
                      <span className="shrink-0">{issue.priority}</span>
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
              <JiraIssueDetailPane issue={selected} onMutated={load} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
