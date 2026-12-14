import React from 'react'
import { ArrowUpRight, CheckCircle2, Circle, Plus, Radio, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl } from '../lib/delivery-client'
import { DeliveryEmpty, DeliverySectionCard } from '../components/DeliveryPrimitives'
import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

export type TodayTodoItem = {
  id: string
  title: string
  details?: string
  dueDate?: string
  priority?: string
  status: 'todo' | 'done' | string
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
  ports,
  newTodoTitle,
  savingTodo,
  onNewTodoTitleChange,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onNavigate
}: {
  todos: TodayTodoItem[]
  pendingTodos: number
  ports: TodayPortEntry[]
  newTodoTitle: string
  savingTodo: boolean
  onNewTodoTitleChange: (val: string) => void
  onAddTodo: (event: React.FormEvent) => void
  onToggleTodo: (item: TodayTodoItem) => void
  onDeleteTodo: (id: string) => void
  onNavigate: (module: DeliveryModuleId) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4 xl:col-span-5">
      <DeliverySectionCard title="个人待办" meta={`${pendingTodos} 未完成`}>
        <form
          onSubmit={onAddTodo}
          className="flex items-center gap-2 border-b border-border px-3.5 py-2"
        >
          <Input
            value={newTodoTitle}
            onChange={(e) => onNewTodoTitleChange(e.target.value)}
            placeholder="输入待办事项，按回车快速保存..."
            className="h-7 text-2xs"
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
        </form>
        {todos.length === 0 ? (
          <DeliveryEmpty title="今日待办已清空" />
        ) : (
          <div className="divide-y divide-border/70">
            {todos.map((item) => {
              const done = item.status === 'done'
              return (
                <div
                  key={item.id}
                  className="group flex items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-accent/40"
                >
                  <button
                    type="button"
                    onClick={() => onToggleTodo(item)}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    {done ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : (
                      <Circle className="size-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        'truncate text-[13px]',
                        done ? 'text-muted-foreground line-through' : 'text-foreground'
                      )}
                    >
                      {item.title}
                    </p>
                    {item.dueDate ? (
                      <span className="font-mono text-3xs text-muted-foreground">
                        截止 {item.dueDate}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="opacity-0 group-hover:opacity-100"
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
