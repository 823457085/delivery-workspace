import React from 'react'
import { ArrowUpRight, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'
import { openUnifiedTeamChat } from '../../lib/orca-bridge'
import type { DeliveryModuleId } from '../../../../../../shared/delivery/delivery-ipc-types'

export type TodayGroupRoomSummary = {
  id: string
  title: string
  workspacePath?: string
  state?: string
  paused?: boolean
}

export function TodayRoomsCard({
  rooms,
  onNavigate
}: {
  rooms: TodayGroupRoomSummary[]
  onNavigate: (module: DeliveryModuleId) => void
}): React.JSX.Element {
  return (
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
          {rooms.slice(0, 6).map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => openUnifiedTeamChat({ roomId: room.id })}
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
  )
}
