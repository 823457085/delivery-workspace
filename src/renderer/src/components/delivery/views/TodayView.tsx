import React, { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, ExternalLink, Layers, Sparkles, Users, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import { launchOrcaAgentTask, openOrcaNativeSessions } from '../lib/orca-bridge'
import { T3MultiModelDialog } from '@/components/sidebar/T3MultiModelDialog'
import {
  DeliveryEmpty,
  DeliveryMetricStrip,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { TodaySideColumn, type TodayPortEntry, type TodayTodoItem } from './TodaySideColumn'
import { CommandCenterQuotaStrip } from './CommandCenterQuotaStrip'
import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

type JiraIssueItem = {
  key: string
  url: string
  summary: string
  status: string
  statusCategory: string
  priority: string
  projectName: string
  assignee: string
  startDate?: string | null
  endDate?: string | null
}

type GroupRoomSummary = {
  id: string
  title: string
  workspacePath?: string
  state?: string
  paused?: boolean
}

export function TodayView({
  liveTick,
  onNavigate
}: {
  liveTick: number
  onNavigate: (module: DeliveryModuleId) => void
}): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [todos, setTodos] = useState<TodayTodoItem[]>([])
  const [issues, setIssues] = useState<JiraIssueItem[]>([])
  const [rooms, setRooms] = useState<GroupRoomSummary[]>([])
  const [ports, setPorts] = useState<TodayPortEntry[]>([])
  const [projectCount, setProjectCount] = useState(0)
  const [sessionCount, setSessionCount] = useState(0)
  const [newTodoTitle, setNewTodoTitle] = useState('')
  const [savingTodo, setSavingTodo] = useState(false)
  const [multiModelOpen, setMultiModelOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const [todoRes, issueRes, roomRes, portRes, projRes, rtRes] = await Promise.allSettled([
      deliveryGet<{ items?: TodayTodoItem[] }>('/api/workspace-todos'),
      deliveryGet<{ issues?: JiraIssueItem[] }>('/api/source/issues'),
      deliveryGet<{ rooms?: GroupRoomSummary[] }>('/api/agent-runtimes/group-chat'),
      deliveryGet<{ ports?: TodayPortEntry[] }>('/api/ports'),
      deliveryGet<{ projects?: unknown[] }>('/api/source/projects'),
      deliveryGet<{ runs?: { conversationId?: string; id: string }[] }>(
        '/api/agent-runtimes?status=0'
      )
    ])
    if (todoRes.status === 'fulfilled') {
      setTodos(todoRes.value.items ?? [])
    }
    if (issueRes.status === 'fulfilled') {
      setIssues(issueRes.value.issues ?? [])
    }
    if (roomRes.status === 'fulfilled') {
      setRooms((roomRes.value.rooms ?? []).slice(0, 6))
    }
    if (portRes.status === 'fulfilled') {
      setPorts(portRes.value.ports ?? [])
    }
    if (projRes.status === 'fulfilled') {
      setProjectCount(projRes.value.projects?.length ?? 0)
    }
    if (rtRes.status === 'fulfilled') {
      const ids = new Set((rtRes.value.runs ?? []).map((r) => r.conversationId || r.id))
      setSessionCount(ids.size)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleAddTodo = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    const title = newTodoTitle.trim()
    if (!title || savingTodo) {
      return
    }
    setSavingTodo(true)
    try {
      await deliveryMutate('/api/workspace-todos', {
        body: { title, status: 'todo', priority: 'normal' }
      })
      setNewTodoTitle('')
      toast.success('已添加今日待办')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '添加失败')
    } finally {
      setSavingTodo(false)
    }
  }

  const handleToggleTodo = async (item: TodayTodoItem): Promise<void> => {
    try {
      await deliveryMutate('/api/workspace-todos', {
        body: { ...item, status: item.status === 'done' ? 'todo' : 'done' }
      })
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新失败')
    }
  }

  const handleDeleteTodo = async (id: string): Promise<void> => {
    try {
      await deliveryMutate('/api/workspace-todos/delete', { body: { id } })
      toast.success('已删除待办')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    }
  }

  const pendingTodos = todos.filter((t) => t.status !== 'done').length
  const runningRooms = rooms.filter((r) => r.state === 'running').length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="指挥台"
        subtitle="全景汇聚今日待办、Jira 任务、真实模型剩余额度、团队群聊与本机活跃端口"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-2xs"
              onClick={() => setMultiModelOpen(true)}
            >
              <Zap className="size-3.5" />
              多模型并行对比
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-2xs"
              onClick={() => void openOrcaNativeSessions()}
            >
              <Layers className="size-3.5" />
              Agent 与会话
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 text-2xs"
              onClick={() => void launchOrcaAgentTask({ name: 'quick-task', prompt: '' })}
            >
              <Sparkles className="size-3.5" />
              新建 Agent 任务
            </Button>
          </>
        }
      />

      <DeliveryMetricStrip
        items={[
          { label: '待办事项', value: pendingTodos, hint: `共 ${todos.length} 项` },
          {
            label: 'Jira 关注任务',
            value: issues.length,
            hint: '进入任务与交付',
            onClick: () => onNavigate('tasks-hub')
          },
          {
            label: '团队协作室',
            value: rooms.length,
            hint: runningRooms > 0 ? `${runningRooms} 个运行中` : '查看额度与接续',
            onClick: () => onNavigate('team-chat')
          },
          {
            label: '本地仓库',
            value: projectCount,
            hint: '一键打开代码工作区',
            onClick: () => onNavigate('projects')
          },
          {
            label: '监听端口',
            value: ports.length,
            hint: '进入运维与知识',
            onClick: () => onNavigate('ops-knowledge')
          },
          {
            label: '历史会话',
            value: sessionCount,
            hint: '在左侧会话流打开续聊',
            onClick: () => void openOrcaNativeSessions()
          }
        ]}
      />

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mb-4">
          <CommandCenterQuotaStrip liveTick={liveTick} onNavigate={onNavigate} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="flex flex-col gap-4 xl:col-span-7">
            <DeliverySectionCard
              title="今日 Jira 任务"
              meta={`${issues.length}`}
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-3xs"
                  onClick={() => onNavigate('tasks-hub')}
                >
                  全部任务
                  <ArrowUpRight className="size-3" />
                </Button>
              }
            >
              {loading && issues.length === 0 ? (
                <DeliveryEmpty loading title="正在读取 Jira 任务..." />
              ) : issues.length === 0 ? (
                <DeliveryEmpty
                  title="当前没有待处理的 Jira 任务"
                  description="可在设置与集成中检查 Jira 鉴权配置，或直接进入工作区开发"
                />
              ) : (
                <div className="divide-y divide-border/70">
                  {issues.map((issue) => (
                    <div
                      key={issue.key}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-2xs font-semibold text-foreground">
                            {issue.key}
                          </span>
                          <DeliveryStatusPill
                            label={issue.status}
                            tone={issue.statusCategory === '完成' ? 'success' : 'active'}
                          />
                          {issue.priority ? (
                            <span className="font-mono text-3xs text-muted-foreground">
                              {issue.priority}
                            </span>
                          ) : null}
                          <span className="text-3xs text-muted-foreground">
                            {issue.projectName}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[13px] text-foreground">
                          {issue.summary}
                        </p>
                        {issue.startDate || issue.endDate ? (
                          <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                            排期：{issue.startDate || '?'} → {issue.endDate || '?'} · 负责人：
                            {issue.assignee || '未指派'}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 gap-1 px-2 text-3xs"
                          onClick={() =>
                            void launchOrcaAgentTask({
                              name: issue.key.toLowerCase(),
                              prompt: `处理 Jira 任务 ${issue.key}：${issue.summary}\n链接：${issue.url}`,
                              jiraKey: issue.key,
                              jiraTitle: issue.summary,
                              jiraUrl: issue.url
                            })
                          }
                        >
                          <Sparkles className="size-3" />
                          AI 开工
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => void openDeliveryExternalUrl(issue.url)}
                          title="在浏览器打开 Jira"
                        >
                          <ExternalLink className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DeliverySectionCard>

            <DeliverySectionCard
              title="最近团队协作室"
              meta={`${rooms.length}`}
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-2 text-3xs"
                  onClick={() => onNavigate('team-chat')}
                >
                  进入团队群聊
                  <ArrowUpRight className="size-3" />
                </Button>
              }
            >
              {rooms.length === 0 ? (
                <DeliveryEmpty title="暂无团队群聊记录" />
              ) : (
                <div className="divide-y divide-border/70">
                  {rooms.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => onNavigate('team-chat')}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-accent/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Users className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {room.title}
                          </span>
                        </div>
                        {room.workspacePath ? (
                          <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                            {room.workspacePath}
                          </p>
                        ) : null}
                      </div>
                      <DeliveryStatusPill
                        label={room.paused ? '已暂停' : room.state || 'idle'}
                        tone={
                          room.state === 'running'
                            ? 'active'
                            : room.state === 'completed'
                              ? 'success'
                              : room.state === 'failed'
                                ? 'danger'
                                : 'neutral'
                        }
                      />
                    </button>
                  ))}
                </div>
              )}
            </DeliverySectionCard>
          </div>

          <TodaySideColumn
            todos={todos}
            pendingTodos={pendingTodos}
            ports={ports}
            newTodoTitle={newTodoTitle}
            savingTodo={savingTodo}
            onNewTodoTitleChange={setNewTodoTitle}
            onAddTodo={(e) => void handleAddTodo(e)}
            onToggleTodo={(item) => void handleToggleTodo(item)}
            onDeleteTodo={(id) => void handleDeleteTodo(id)}
            onNavigate={onNavigate}
          />
        </div>
      </div>
      <T3MultiModelDialog open={multiModelOpen} onOpenChange={setMultiModelOpen} />
    </div>
  )
}
