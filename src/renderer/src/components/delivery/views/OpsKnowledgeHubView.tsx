import React, { useState } from 'react'
import { BookOpen, Compass, Radio } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { PortMonitorView } from './PortMonitorView'
import { SystemsCatalogView } from './SystemsCatalogView'
import { KnowledgeView } from './KnowledgeView'

type OpsHubTab = 'ports' | 'systems' | 'confluence'

const TABS: { id: OpsHubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] =
  [
    { id: 'ports', label: '端口检测', icon: Radio },
    { id: 'systems', label: '系统环境导航', icon: Compass },
    { id: 'confluence', label: 'Confluence 文档', icon: BookOpen }
  ]

export function OpsKnowledgeHubView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [tab, setTab] = useState<OpsHubTab>('ports')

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
        {tab === 'ports' ? (
          <PortMonitorView liveTick={liveTick} />
        ) : tab === 'systems' ? (
          <SystemsCatalogView liveTick={liveTick} />
        ) : (
          <KnowledgeView />
        )}
      </div>
    </div>
  )
}
