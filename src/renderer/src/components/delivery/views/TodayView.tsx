import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ExternalLink, Layers, Sparkles, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import {
  launchOrcaAgentTask,
  openOrcaNativeSessions,
  openUnifiedTeamChat
} from '../lib/orca-bridge'
import { isDeliveryMobileWebClient } from '../lib/mobile-delivery-runtime'
import { openUnifiedNewSessionModal } from '@/components/sidebar/unified-new-session-state'
import {
  DeliveryEmpty,
  DeliveryMetricStrip,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import {
  TodaySideColumn,
  type TodayPortEntry,
  type TodayTodoItem,
  type TodoPriority
} from './TodaySideColumn'
import { CommandCenterQuotaStrip } from './CommandCenterQuotaStrip'
import { TodayRoomsCard, type TodayGroupRoomSummary } from './today/TodayRoomsCard'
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

function isDoneCategory(category?: string): boolean {
  return category === '完成' || category === 'Done'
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
  const [todoSourceNote, setTodoSourceNote] = useState('')
  const [issues, setIssues] = useState<JiraIssueItem[]>([])
  const [rooms, setRooms] = useState<TodayGroupRoomSummary[]>([])
  const [ports, setPorts] = useState<TodayPortEntry[]>([])
  const [projectCount, setProjectCount] = useState(0)
  const [sessionCount, setSessionCount] = useState(0)
  const [newTodoTitle, setNewTodoTitle] = useState('')
  const [newTodoDueDate, setNewTodoDueDate] = useState('')
  const [newTodoPriority, setNewTodoPriority] = useState<TodoPriority>('normal')
  const [savingTodo, setSavingTodo] = useState(false)
  const loadSeqRef = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    const [todoRes, issueRes, roomRes, portRes, projRes, rtRes] = await Promise.allSettled([
      deliveryGet<{
        items?: TodayTodoItem[]
        source?: { mode?: string }
        warning?: string
      }>('/api/workspace-todos'),
      deliveryGet<{ issues?: JiraIssueItem[] }>(
        '/api/source/issues?allTime=true&includeSubtasks=true&includeDone=false&maxResults=200'
      ),
      deliveryGet<{ rooms?: TodayGroupRoomSummary[] }>('/api/agent-runtimes/group-chat'),
      deliveryGet<{ ports?: TodayPortEntry[] }>('/api/ports'),
      deliveryGet<{ projects?: unknown[] }>('/api/source/projects'),
      deliveryGet<{ runs?: { conversationId?: string; id: string }[] }>(
        '/api/agent-runtimes?status=0'
      )
    ])
    if (seq !== loadSeqRef.current) {
      return
    }
    if (todoRes.status === 'fulfilled') {
      setTodos(todoRes.value.items ?? [])
      setTodoSourceNote(
        todoRes.value.warning
          ? '同步告警'
          : todoRes.value.source?.mode === 'taskflow'
            ? 'TaskFlow'
            : ''
      )
    }
    if (issueRes.status === 'fulfilled') {
      setIssues(issueRes.value.issues ?? [])
    }
    if (roomRes.status === 'fulfilled') {
      setRooms(roomRes.value.rooms ?? [])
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
        body: {
          title,
          details: '',
          dueDate: newTodoDueDate || '',
          priority: newTodoPriority,
          status: 'todo'
        },
        confirmed: true
      })
      setNewTodoTitle('')
      setNewTodoDueDate('')
      setNewTodoPriority('normal')
      toast.success('已添加今日待办')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '添加失败')
    } finally {
      setSavingTodo(false)
    }
  }

  const handleUpdateTodo = async (
    item: TodayTodoItem,
    patch: Partial<TodayTodoItem>
  ): Promise<void> => {
    const merged = { ...item, ...patch }
    try {
      // Strictly pick schema-allowed fields (never spread createdAt / updatedAt)
      await deliveryMutate('/api/workspace-todos', {
        body: {
          id: merged.id,
          title: merged.title,
          details: merged.details ?? '',
          dueDate: merged.dueDate ?? '',
          priority: merged.priority === 'high' ? 'high' : 'normal',
          status: merged.status === 'doing' || merged.status === 'done' ? merged.status : 'todo'
        },
        confirmed: true
      })
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新待办失败')
    }
  }

  const handleDeleteTodo = async (id: string): Promise<void> => {
    try {
      await deliveryMutate('/api/workspace-todos/delete', { body: { id }, confirmed: true })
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
          isDeliveryMobileWebClient() ? (
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 text-2xs"
              onClick={() => openUnifiedTeamChat({ createNew: true })}
            >
              <Sparkles className="size-3.5" />
              新建群聊
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-2xs"
                onClick={() => openUnifiedNewSessionModal({ mode: 'race' })}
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
                会话与群聊
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1.5 text-2xs"
                onClick={() => openUnifiedNewSessionModal({ mode: 'chat' })}
              >
                <Sparkles className="size-3.5" />
                新建对话 / 群聊
              </Button>
            </>
          )
        }
      />

      <DeliveryMetricStrip
        items={[
          { label: '待办事项', value: pendingTodos, hint: `共 ${todos.length} 项` },
          {
            label: 'Jira 进行中',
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
              title="活跃 Jira 任务"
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
                  title="当前没有未完成的 Jira 任务"
                  description="可在设置与集成中检查 Jira 鉴权配置，或直接进入工作区开发"
                />
              ) : (
                <div className="divide-y divide-border/70">
                  {issues.slice(0, 12).map((issue) => (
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
                            tone={isDoneCategory(issue.statusCategory) ? 'success' : 'active'}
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

            <TodayRoomsCard rooms={rooms} onNavigate={onNavigate} />
          </div>

          <TodaySideColumn
            todos={todos}
            pendingTodos={pendingTodos}
            todoSourceNote={todoSourceNote}
            ports={ports}
            newTodoTitle={newTodoTitle}
            newTodoDueDate={newTodoDueDate}
            newTodoPriority={newTodoPriority}
            savingTodo={savingTodo}
            onNewTodoTitleChange={setNewTodoTitle}
            onNewTodoDueDateChange={setNewTodoDueDate}
            onNewTodoPriorityChange={setNewTodoPriority}
            onAddTodo={(e) => void handleAddTodo(e)}
            onUpdateTodo={(item, patch) => void handleUpdateTodo(item, patch)}
            onDeleteTodo={(id) => void handleDeleteTodo(id)}
            onNavigate={onNavigate}
          />
        </div>
      </div>
    </div>
  )
}
