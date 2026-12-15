import React, { useEffect, useMemo, useRef, useState } from 'react'
import { User } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { DeliveryEmpty } from '../components/DeliveryPrimitives'
import {
  formatCollaborationState,
  formatShortTime,
  formatTurnState,
  isTaskActive
} from './team-chat/team-chat-helpers'
import { buildCollaborationChatStream } from './team-chat/team-chat-stream'
import { TeamTurnCard } from './team-chat/TeamTurnCard'
import { TeamCollabMessageCard } from './team-chat/TeamCollabMessageCard'
import { TeamPipelineBar } from './team-chat/TeamPipelineBar'
import { TeamTaskActionBanner } from './team-chat/TeamTaskActionBanner'
import { TeamRoomHeader } from './team-chat/TeamRoomHeader'
import type {
  QuestionReplyTarget,
  TeamAccessMode,
  TeamCollaborationEnvelope,
  TeamPlanDecisionAction,
  TeamRoomDetail,
  TeamRun,
  TeamTaskDecisionAction
} from './team-chat/team-chat-types'

export function TeamRoomThread({
  teamName,
  detail,
  loading,
  submittingAction,
  accessMode,
  detailsOpen,
  activeQuestionId,
  onToggleDetails,
  onInspectRun,
  onOpenTeamSettings,
  onReplyQuestion,
  onMentionMember,
  onPlanAction,
  onTaskDecision,
  onRoomAction
}: {
  teamName: string
  detail: TeamRoomDetail | null
  loading: boolean
  submittingAction?: boolean
  accessMode: TeamAccessMode
  detailsOpen: boolean
  activeQuestionId?: string
  onToggleDetails: () => void
  onInspectRun: (runId: string) => void
  onOpenTeamSettings: () => void
  onReplyQuestion: (target: QuestionReplyTarget) => void
  onMentionMember: (member: { id: string; name: string }) => void
  onPlanAction: (taskId: string, planRevision: number, action: TeamPlanDecisionAction) => void
  onTaskDecision: (taskId: string, action: TeamTaskDecisionAction, nodeId?: string) => void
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
  const nearBottomRef = useRef(true)
  const lastRoomIdRef = useRef('')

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
  const latestRound = room?.rounds?.at(-1)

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
    nearBottomRef.current = true
  }, [room?.id])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !room?.id) {
      return
    }
    const switchedRoom = lastRoomIdRef.current !== room.id
    lastRoomIdRef.current = room.id
    if (switchedRoom || nearBottomRef.current) {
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
    : formatTurnState(latestRound?.state)
  const roomIsActive =
    Boolean(activeTask && isTaskActive(activeTask.state)) ||
    ['queued', 'running'].includes(latestRound?.state || '')
  const canContinue = Boolean(
    !roomIsActive &&
    room.paused &&
    latestRound &&
    !['completed', 'cancelled'].includes(latestRound.state || '')
  )
  const canRerun = Boolean(!roomIsActive && room.workspacePath && latestRound?.automatic?.taskId)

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

  const handleScroll = (): void => {
    const el = scrollRef.current
    if (!el) {
      return
    }
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <TeamRoomHeader
        teamName={teamName}
        room={room}
        statusLabel={headerStatus.label}
        statusTone={headerStatus.tone}
        roomIsActive={roomIsActive}
        canContinue={canContinue}
        canRerun={canRerun}
        latestRoundId={latestRound?.id}
        submittingAction={submittingAction}
        accessMode={accessMode}
        detailsOpen={detailsOpen}
        onToggleDetails={onToggleDetails}
        onOpenTeamSettings={onOpenTeamSettings}
        onRoomAction={onRoomAction}
      />

      <TeamPipelineBar
        task={activeTask}
        latestTurns={latestRound?.turns}
        runsById={runsById}
        onInspectRun={onInspectRun}
      />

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

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-5 py-5"
      >
        <div className="mx-auto flex max-w-4xl flex-col gap-5">
          {(room.rounds ?? []).map((round) => {
            const turns = (round.turns ?? []).filter(
              (t) => roleFilter === 'all' || t.member?.id === roleFilter
            )
            const collabItems = round.automatic?.taskId
              ? buildCollaborationChatStream(
                  collaborations,
                  detailRuns ?? [],
                  round.automatic.taskId
                )
              : []
            const isLatestRound = round.id === latestRound?.id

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
                    isLatestRound={isLatestRound}
                    submittingAction={submittingAction}
                    onToggleCollapse={() => toggleTurn(turn.id)}
                    onCopy={(md) => void copyMarkdown(`turn:${turn.id}`, md)}
                    onInspectRun={onInspectRun}
                    onMentionMember={onMentionMember}
                    onRoomAction={onRoomAction}
                  />
                ))}

                {collabItems.map((item) => (
                  <TeamCollabMessageCard
                    key={item.id}
                    item={item}
                    selectedQuestion={activeQuestionId === item.message.id}
                    onReplyQuestion={onReplyQuestion}
                    onMentionMember={onMentionMember}
                  />
                ))}
              </div>
            )
          })}

          <TeamTaskActionBanner
            task={activeTask}
            submitting={Boolean(submittingAction)}
            onPlanAction={onPlanAction}
            onTaskDecision={onTaskDecision}
          />
        </div>
      </div>
    </div>
  )
}
