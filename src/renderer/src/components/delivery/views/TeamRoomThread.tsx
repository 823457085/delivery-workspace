import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, PanelRight, Pause, Play, Settings2, Trash2, User } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import { DeliveryEmpty, DeliveryStatusPill } from '../components/DeliveryPrimitives'
import {
  formatCollaborationState,
  formatShortTime,
  formatTurnState,
  isTaskActive,
  workspaceFolderName
} from './team-chat/team-chat-helpers'
import { buildCollaborationChatStream } from './team-chat/team-chat-stream'
import { TeamTurnCard } from './team-chat/TeamTurnCard'
import { TeamCollabMessageCard } from './team-chat/TeamCollabMessageCard'
import type {
  QuestionReplyTarget,
  TeamAccessMode,
  TeamCollaborationEnvelope,
  TeamRoomDetail,
  TeamRun
} from './team-chat/team-chat-types'

export function TeamRoomThread({
  teamName,
  detail,
  loading,
  accessMode,
  detailsOpen,
  activeQuestionId,
  onToggleDetails,
  onInspectRun,
  onOpenTeamSettings,
  onReplyQuestion,
  onRoomAction
}: {
  teamName: string
  detail: TeamRoomDetail | null
  loading: boolean
  accessMode: TeamAccessMode
  detailsOpen: boolean
  activeQuestionId?: string
  onToggleDetails: () => void
  onInspectRun: (runId: string) => void
  onOpenTeamSettings: () => void
  onReplyQuestion: (target: QuestionReplyTarget) => void
  onRoomAction: (
    roomId: string,
    endpoint: 'action' | 'retry' | 'fallback' | 'delete',
    body?: Record<string, unknown>
  ) => void
}): React.JSX.Element {
  const [roleFilter, setRoleFilter] = useState('all')
  const [collapsedTurns, setCollapsedTurns] = useState<Set<string>>(() => new Set())
  const [copiedKey, setCopiedKey] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const room = detail?.room
  const detailRuns = detail?.runs

  const runsById = useMemo(() => {
    const map = new Map<string, TeamRun>()
    for (const run of detailRuns ?? []) {
      map.set(run.id, run)
    }
    return map
  }, [detailRuns])

  const collaborations = useMemo<TeamCollaborationEnvelope[]>(() => {
    if (detail?.collaborations?.length) {
      return detail.collaborations
    }
    return detail?.collaboration ? [detail.collaboration] : []
  }, [detail?.collaboration, detail?.collaborations])

  const activeTask = detail?.collaboration?.task ?? collaborations.at(-1)?.task

  const spokenRoles = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>()
    for (const round of room?.rounds ?? []) {
      for (const turn of round.turns ?? []) {
        const id = turn.member?.id || 'member'
        const name = turn.member?.name || id
        const prev = counts.get(id)
        counts.set(id, { id, name, count: (prev?.count ?? 0) + 1 })
      }
    }
    return [...counts.values()]
  }, [room?.rounds])

  useEffect(() => {
    setRoleFilter('all')
    setCollapsedTurns(new Set())
  }, [room?.id])

  useEffect(() => {
    const el = scrollRef.current
    if (el && room?.id) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
      })
    }
  }, [room?.id, room?.rounds?.length, detail?.collaboration?.task?.chat?.messages?.length])

  if (!detail || !room) {
    return (
      <DeliveryEmpty
        loading={loading}
        title={loading ? '正在加载团队群聊...' : '从左侧选择一个群聊，或点击「新建」发起团队协作'}
      />
    )
  }

  const headerStatus = activeTask
    ? formatCollaborationState(activeTask.state)
    : formatTurnState(room.rounds?.at(-1)?.state)
  const roomIsActive =
    Boolean(activeTask && isTaskActive(activeTask.state)) ||
    ['queued', 'running'].includes(room.rounds?.at(-1)?.state || '')

  const copyMarkdown = async (key: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success('已复制内容')
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1500)
    } catch {
      toast.error('复制失败')
    }
  }

  const toggleTurn = (turnId: string): void => {
    setCollapsedTurns((prev) => {
      const next = new Set(prev)
      if (next.has(turnId)) {
        next.delete(turnId)
      } else {
        next.add(turnId)
      }
      return next
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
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
          <DeliveryStatusPill label={headerStatus.label} tone={headerStatus.tone} />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {room.workspacePath ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs"
              title={room.workspacePath}
              onClick={() => void openProjectInOrcaWorkspace(room.workspacePath!)}
            >
              <FolderOpen className="size-3.5" />
              <span className="max-w-[140px] truncate">
                {workspaceFolderName(room.workspacePath)}
              </span>
            </Button>
          ) : null}
          {roomIsActive ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs"
              onClick={() =>
                onRoomAction(room.id, 'action', {
                  action: room.paused ? 'continue' : 'pause',
                  accessMode
                })
              }
            >
              {room.paused ? <Play className="size-3" /> : <Pause className="size-3" />}
              {room.paused ? '继续执行' : '暂停'}
            </Button>
          ) : null}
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
            onClick={() => onRoomAction(room.id, 'delete')}
            title="删除群聊"
          >
            <Trash2 className="size-3.5 text-muted-foreground" />
          </Button>
        </div>
      </header>

      {spokenRoles.length > 1 ? (
        <div className="flex items-center gap-1.5 border-b border-border/70 bg-background px-4 py-1.5">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={cn(
              'rounded-full px-2.5 py-0.5 text-3xs transition-colors',
              roleFilter === 'all'
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            全部发言
          </button>
          {spokenRoles.map((role) => (
            <button
              key={role.id}
              type="button"
              onClick={() => setRoleFilter((prev) => (prev === role.id ? 'all' : role.id))}
              className={cn(
                'rounded-full px-2.5 py-0.5 text-3xs transition-colors',
                roleFilter === role.id
                  ? 'bg-accent font-medium text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {role.name} ({role.count})
            </button>
          ))}
        </div>
      ) : null}

      <div ref={scrollRef} className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-5">
          {(room.rounds ?? []).map((round) => {
            const turns = (round.turns ?? []).filter(
              (t) => roleFilter === 'all' || t.member?.id === roleFilter
            )
            const collabItems = buildCollaborationChatStream(
              collaborations,
              detailRuns ?? [],
              round.automatic?.taskId
            )

            return (
              <div key={round.id} className="flex flex-col gap-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-foreground">
                    <User className="size-3.5" />
                  </div>
                  <div className="min-w-0 flex-1 rounded-xl border border-border bg-card px-4 py-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-2xs font-semibold text-foreground">你</span>
                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        {formatShortTime(round.createdAt)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
                      {round.text}
                    </p>
                  </div>
                </div>

                {round.automatic?.error ? (
                  <div className="ml-10 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-2xs text-destructive">
                    {round.automatic.error}
                  </div>
                ) : null}

                {(round.turns ?? []).length > 1 ? (
                  <div className="ml-10 flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-card/40 px-3 py-2">
                    <span className="mr-1 text-3xs font-medium text-muted-foreground">
                      团队接力
                    </span>
                    {(round.turns ?? []).map((t, idx) => {
                      const st = formatTurnState(t.status || t.state)
                      return (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-3xs"
                        >
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {idx + 1}
                          </span>
                          <span className="font-medium text-foreground">{t.member?.name}</span>
                          <span className="text-muted-foreground">· {st.label}</span>
                        </span>
                      )
                    })}
                  </div>
                ) : null}

                {turns.map((turn) => (
                  <TeamTurnCard
                    key={turn.id}
                    roomId={room.id}
                    turn={turn}
                    run={turn.runId ? runsById.get(turn.runId) : undefined}
                    accessMode={accessMode}
                    collapsed={collapsedTurns.has(turn.id)}
                    copied={copiedKey === `turn:${turn.id}`}
                    hasFollowUpItems={collabItems.length > 0}
                    onToggleCollapse={() => toggleTurn(turn.id)}
                    onCopy={(md) => void copyMarkdown(`turn:${turn.id}`, md)}
                    onInspectRun={onInspectRun}
                    onRoomAction={onRoomAction}
                  />
                ))}

                {collabItems.map((item) => (
                  <TeamCollabMessageCard
                    key={item.id}
                    item={item}
                    selectedQuestion={activeQuestionId === item.message.id}
                    onReplyQuestion={onReplyQuestion}
                  />
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
