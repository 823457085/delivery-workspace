import React, { useState } from 'react'
import { Blocks, MessageSquare, Settings2 } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { DeliverySettingsView } from './DeliverySettingsView'
import { WeComMessagesView } from './WeComMessagesView'
import { CustomPluginsView } from './CustomPluginsView'
import type { DeliveryConnectionStatus } from '../../../../../shared/delivery/delivery-ipc-types'

type SettingsHubTab = 'connection' | 'wecom' | 'plugins'

const TABS: {
  id: SettingsHubTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: 'connection', label: '连接与账号', icon: Settings2 },
  { id: 'wecom', label: '企微与汇报', icon: MessageSquare },
  { id: 'plugins', label: '插件与集成', icon: Blocks }
]

export function SettingsGovernanceHubView({
  status,
  onStatusChange,
  liveTick
}: {
  status: DeliveryConnectionStatus | null
  onStatusChange: (next: DeliveryConnectionStatus) => void
  liveTick: number
}): React.JSX.Element {
  const [tab, setTab] = useState<SettingsHubTab>('connection')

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
        {tab === 'connection' ? (
          <DeliverySettingsView status={status} onStatusChange={onStatusChange} />
        ) : tab === 'wecom' ? (
          <WeComMessagesView />
        ) : (
          <CustomPluginsView liveTick={liveTick} />
        )}
      </div>
    </div>
  )
}
