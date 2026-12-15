import React, { useMemo, useState } from 'react'
import { ArrowUpRight, CheckCircle2, Circle, Clock, Flag, Plus, Radio, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl } from '../lib/delivery-client'
import { DeliveryEmpty, DeliverySectionCard } from '../components/DeliveryPrimitives'
import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

export type TodoStatus = 'todo' | 'doing' | 'done'
export type TodoPriority = 'normal' | 'high'

export type TodayTodoItem = {
  id: string
  title: string
  details?: string
  dueDate?: string
  priority?: TodoPriority
  status: TodoStatus
}

export type TodayPortEntry = {
  port: number
  status: string
  listeners: {
    pid: number
    process: string
    service?: string
    project?: { name: string; workspacePath: string; branch: string }
  }[]
}

export function TodaySideColumn({
  todos,
  pendingTodos,
  todoSourceNote,
  ports,
  newTodoTitle,
  newTodoDueDate,
  newTodoPriority,
  savingTodo,
  onNewTodoTitleChange,
  onNewTodoDueDateChange,
  onNewTodoPriorityChange,
  onAddTodo,
  onUpdateTodo,
  onDeleteTodo,
  onNavigate
}: {
  todos: TodayTodoItem[]
  pendingTodos: number
  todoSourceNote?: string
  ports: TodayPortEntry[]
  newTodoTitle: string
  newTodoDueDate: string
  newTodoPriority: TodoPriority
  savingTodo: boolean
  onNewTodoTitleChange: (val: string) => void
  onNewTodoDueDateChange: (val: string) => void
  onNewTodoPriorityChange: (val: TodoPriority) => void
  onAddTodo: (event: React.FormEvent) => void
  onUpdateTodo: (item: TodayTodoItem, patch: Partial<TodayTodoItem>) => void
  onDeleteTodo: (id: string) => void
  onNavigate: (module: DeliveryModuleId) => void
}): React.JSX.Element {
  const [todoTab, setTodoTab] = useState<'open' | 'all' | 'done'>('open')

  const visibleTodos = useMemo(() => {
    const filtered = todos.filter((item) => {
      if (todoTab === 'open') {
        return item.status !== 'done'
      }
      if (todoTab === 'done') {
        return item.status === 'done'
      }
      return true
    })
    return [...filtered].sort((a, b) => {
      const pa = a.priority === 'high' ? 0 : 1
      const pb = b.priority === 'high' ? 0 : 1
      if (pa !== pb) {
        return pa - pb
      }
      return (a.dueDate || '9999').localeCompare(b.dueDate || '9999')
    })
  }, [todoTab, todos])

  const cycleStatus = (status: TodoStatus): TodoStatus =>
    status === 'todo' ? 'doing' : status === 'doing' ? 'done' : 'todo'

  return (
    <div className="flex flex-col gap-4 xl:col-span-5">
      <DeliverySectionCard
        title="个人待办"
        meta={
          todoSourceNote ? `${pendingTodos} 未完成 · ${todoSourceNote}` : `${pendingTodos} 未完成`
        }
        actions={
          <div className="flex items-center gap-1">
            {(
              [
                ['open', '未完成'],
                ['all', '全部'],
                ['done', '已完成']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTodoTab(id)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-3xs transition-colors',
                  todoTab === id
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        <form
          onSubmit={onAddTodo}
          className="flex flex-col gap-2 border-b border-border px-3.5 py-2.5"
        >
          <div className="flex items-center gap-1.5">
            <Input
              value={newTodoTitle}
              onChange={(e) => onNewTodoTitleChange(e.target.value)}
              placeholder="输入待办事项，按回车保存..."
              className="h-7 flex-1 text-2xs md:text-2xs"
            />
            <Button
              type="submit"
              size="sm"
              className="h-7 shrink-0 gap-1 px-2.5 text-2xs"
              disabled={!newTodoTitle.trim() || savingTodo}
            >
              <Plus className="size-3.5" />
              添加
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={newTodoDueDate}
              onChange={(e) => onNewTodoDueDateChange(e.target.value)}
              className="h-6 rounded-md border border-input bg-transparent px-1.5 font-mono text-3xs text-muted-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
            />
            <button
              type="button"
              onClick={() =>
                onNewTodoPriorityChange(newTodoPriority === 'high' ? 'normal' : 'high')
              }
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded border px-2 text-3xs transition-colors',
                newTodoPriority === 'high'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                  : 'border-border/70 text-muted-foreground hover:bg-accent/40 hover:text-foreground'
              )}
            >
              <Flag className="size-2.5" />
              {newTodoPriority === 'high' ? '高优先' : '普通'}
            </button>
          </div>
        </form>
        {visibleTodos.length === 0 ? (
          <DeliveryEmpty title={todoTab === 'done' ? '暂无已完成待办' : '今日待办已清空'} />
        ) : (
          <div className="divide-y divide-border/70">
            {visibleTodos.map((item) => {
              const done = item.status === 'done'
              const doing = item.status === 'doing'
              return (
                <div
                  key={item.id}
                  className="group flex items-center gap-2 px-3.5 py-2 transition-colors hover:bg-accent/40"
                >
                  <button
                    type="button"
                    title="切换待办 / 进行中 / 已完成"
                    onClick={() => onUpdateTodo(item, { status: cycleStatus(item.status) })}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    {done ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : doing ? (
                      <Clock className="size-4 text-blue-400" />
                    ) : (
                      <Circle className="size-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {item.priority === 'high' ? (
                        <Flag className="size-3 shrink-0 text-amber-400" />
                      ) : null}
                      <p
                        className={cn(
                          'truncate text-[13px]',
                          done ? 'text-muted-foreground line-through' : 'text-foreground'
                        )}
                      >
                        {item.title}
                      </p>
                    </div>
                    {item.dueDate ? (
                      <span className="font-mono text-3xs text-muted-foreground">
                        截止 {item.dueDate}
                      </span>
                    ) : null}
                  </div>
                  <T3Select
                    value={item.status}
                    onValueChange={(v) => onUpdateTodo(item, { status: v as TodoStatus })}
                    searchable={false}
                    variant="ghost"
                    align="end"
                    className="w-[82px] text-3xs"
                    contentClassName="w-[104px]"
                    options={[
                      { value: 'todo', label: '待办' },
                      { value: 'doing', label: '进行中' },
                      { value: 'done', label: '已完成' }
                    ]}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => onDeleteTodo(item.id)}
                    title="删除待办"
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </DeliverySectionCard>

      <DeliverySectionCard
        title="本机活跃端口"
        meta={`${ports.length}`}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 gap-1 px-2 text-3xs"
            onClick={() => onNavigate('ops-knowledge')}
          >
            端口管理
            <ArrowUpRight className="size-3" />
          </Button>
        }
      >
        {ports.length === 0 ? (
          <DeliveryEmpty title="未检测到本机开发监听端口" />
        ) : (
          <div className="divide-y divide-border/70">
            {ports.slice(0, 8).map((entry) => {
              const first = entry.listeners?.[0]
              return (
                <div
                  key={entry.port}
                  className="flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-accent/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Radio className="size-3.5 shrink-0 text-emerald-500" />
                    <span className="font-mono text-2xs font-semibold text-foreground">
                      :{entry.port}
                    </span>
                    <span className="truncate text-2xs text-muted-foreground">
                      {first?.project?.name || first?.service || first?.process || 'listener'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 font-mono text-3xs"
                    onClick={() => void openDeliveryExternalUrl(`http://127.0.0.1:${entry.port}`)}
                  >
                    访问
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </DeliverySectionCard>
    </div>
  )
}
