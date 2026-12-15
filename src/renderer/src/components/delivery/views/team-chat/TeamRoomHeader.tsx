import React from 'react'
import {
  FolderOpen,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Trash2
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openProjectInOrcaWorkspace } from '../../lib/orca-bridge'
import { resolveDeliveryProjectForPath } from '../../lib/delivery-project-catalog'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { workspaceFolderName } from './team-chat-helpers'
import type { TeamAccessMode, TeamRoomDetail } from './team-chat-types'

export function TeamRoomHeader({
  teamName,
  room,
  statusLabel,
  statusTone,
  roomIsActive,
  canContinue,
  canRerun,
  latestRoundId,
  submittingAction,
  accessMode,
  detailsOpen,
  onToggleDetails,
  onOpenTeamSettings,
  onRoomAction
}: {
  teamName: string
  room: TeamRoomDetail['room']
  statusLabel: string
  statusTone: 'active' | 'success' | 'warning' | 'danger' | 'neutral'
  roomIsActive: boolean
  canContinue?: boolean
  canRerun: boolean
  latestRoundId?: string
  submittingAction?: boolean
  accessMode: TeamAccessMode
  detailsOpen: boolean
  onToggleDetails: () => void
  onOpenTeamSettings: () => void
  onRoomAction: (
    roomId: string,
    endpoint: 'action' | 'retry' | 'fallback' | 'delete',
    body?: Record<string, unknown>
  ) => void
}): React.JSX.Element {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/30 px-4 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="shrink-0 text-2xs font-semibold text-muted-foreground">{teamName}</span>
        <span className="text-muted-foreground/50">/</span>
        <h2
          className="min-w-0 truncate text-[13px] font-semibold text-foreground"
          title={room.title}
        >
          {room.title}
        </h2>
        <DeliveryStatusPill label={statusLabel} tone={statusTone} />
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {room.workspacePath ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-3xs"
            title={room.workspacePath}
            onClick={() => {
              const resolved = resolveDeliveryProjectForPath(room.workspacePath)
              void openProjectInOrcaWorkspace(room.workspacePath!, resolved?.name)
            }}
          >
            <FolderOpen className="size-3.5" />
            <span className="max-w-[160px] truncate">
              {resolveDeliveryProjectForPath(room.workspacePath)?.name ||
                workspaceFolderName(room.workspacePath)}
            </span>
          </Button>
        ) : null}
        {roomIsActive ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs"
              disabled={submittingAction}
              onClick={() =>
                onRoomAction(
                  room.id,
                  'action',
                  room.paused ? { action: 'continue', accessMode } : { action: 'pause' }
                )
              }
            >
              {room.paused ? <Play className="size-3" /> : <Pause className="size-3" />}
              {room.paused ? '继续' : '暂停'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={submittingAction}
              title="终止当前执行中的本轮任务"
              onClick={() => onRoomAction(room.id, 'action', { action: 'cancel' })}
            >
              <Square className="size-3" />
              停止
            </Button>
          </>
        ) : (
          <>
            {canContinue ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1 px-2 text-3xs"
                disabled={submittingAction}
                onClick={() => onRoomAction(room.id, 'action', { action: 'continue', accessMode })}
              >
                <Play className="size-3" />
                继续
              </Button>
            ) : null}
            {canRerun && latestRoundId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-3xs"
                disabled={submittingAction}
                title="按最新代码重新执行本轮目标"
                onClick={() =>
                  onRoomAction(room.id, 'action', {
                    action: 'rerun',
                    roundId: latestRoundId,
                    accessMode
                  })
                }
              >
                <RotateCcw className="size-3" />
                重跑本轮
              </Button>
            ) : null}
          </>
        )}
        <Button
          type="button"
          variant={detailsOpen ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7 gap-1 px-2 text-3xs"
          onClick={onToggleDetails}
        >
          <PanelRight className="size-3.5" />
          执行详情
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onOpenTeamSettings}
          title="团队岗位与模型设置"
        >
          <Settings2 className="size-3.5 text-muted-foreground" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={submittingAction}
          onClick={() => onRoomAction(room.id, 'delete')}
          title="删除群聊"
        >
          <Trash2 className="size-3.5 text-muted-foreground" />
        </Button>
      </div>
    </header>
  )
}
