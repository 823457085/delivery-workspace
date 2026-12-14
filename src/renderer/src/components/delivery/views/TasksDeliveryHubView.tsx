import React, { useState } from 'react'
import { Bug, CalendarRange, PlayCircle, Sparkles } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { JiraTasksView } from './JiraTasksView'
import { RequirementDevView } from './RequirementDevView'
import { JiraFixView } from './JiraFixView'
import { ExecutionCenterView } from './ExecutionCenterView'

type TasksHubTab = 'jira' | 'design' | 'fix' | 'queue'

const TABS: {
  id: TasksHubTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: 'jira', label: 'Jira 任务与日历', icon: CalendarRange },
  { id: 'design', label: '需求开发', icon: Sparkles },
  { id: 'fix', label: 'Jira 缺陷修复', icon: Bug },
  { id: 'queue', label: '自动化队列', icon: PlayCircle }
]

export function TasksDeliveryHubView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [tab, setTab] = useState<TasksHubTab>('jira')

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-1 border-b border-border bg-card/40 px-4 py-1.5">
        {TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              data-hub-tab={item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-2xs font-medium transition-colors',
                active
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === 'jira' ? (
          <JiraTasksView liveTick={liveTick} />
        ) : tab === 'design' ? (
          <RequirementDevView liveTick={liveTick} />
        ) : tab === 'fix' ? (
          <JiraFixView liveTick={liveTick} />
        ) : (
          <ExecutionCenterView liveTick={liveTick} />
        )}
      </div>
    </div>
  )
}
