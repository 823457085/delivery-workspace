import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { TeamRoomThread } from './TeamRoomThread'
import { TeamRoomSidebar } from './team-chat/TeamRoomSidebar'
import { TeamMemberModal } from './team-chat/TeamMemberModal'
import { TeamRunDetailsDrawer } from './team-chat/TeamRunDetailsDrawer'
import { TeamNewRoomLaunchpad } from './team-chat/TeamNewRoomLaunchpad'
import { TeamChatComposer } from './team-chat/TeamChatComposer'
import { isTaskActive } from './team-chat/team-chat-helpers'
import type {
  LocalProjectOption,
  QuestionReplyTarget,
  TeamAccessMode,
  TeamConfig,
  TeamRoomDetail,
  TeamRoomSummary,
  TeamRuntimeOption
} from './team-chat/team-chat-types'

export function TeamChatView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState<TeamConfig | null>(null)
  const [rooms, setRooms] = useState<TeamRoomSummary[]>([])
  const [runtimes, setRuntimes] = useState<TeamRuntimeOption[]>([])
  const [projects, setProjects] = useState<LocalProjectOption[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState('')
  const [detail, setDetail] = useState<TeamRoomDetail | null>(null)
  const [creatingNew, setCreatingNew] = useState(false)

  const [composerText, setComposerText] = useState('')
  const [newWorkspacePath, setNewWorkspacePath] = useState('')
  const [recipientId, setRecipientId] = useState('all')
  const [accessMode, setAccessMode] = useState<TeamAccessMode>('full')
  const [questionTarget, setQuestionTarget] = useState<QuestionReplyTarget | null>(null)
  const [sending, setSending] = useState(false)

  const [membersModalOpen, setMembersModalOpen] = useState(false)
  const [initialMemberId, setInitialMemberId] = useState('')
  const [savingConfig, setSavingConfig] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [focusedRunId, setFocusedRunId] = useState('')

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const loadDashboard = useCallback(async () => {
    try {
      const gcRes = await deliveryGet<{
        config?: TeamConfig
        rooms?: TeamRoomSummary[]
      }>('/api/agent-runtimes/group-chat')
      if (gcRes.config) {
        setConfig(gcRes.config)
      }
      const nextRooms = gcRes.rooms ?? []
      setRooms(nextRooms)
      setSelectedRoomId((prev) => prev || nextRooms[0]?.id || '')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadCatalogs = useCallback(async () => {
    void deliveryGet<{ runtimes?: TeamRuntimeOption[] }>('/api/agent-runtimes/status')
      .then((res) => setRuntimes(res.runtimes ?? []))
      .catch(() => {})
    void deliveryGet<{ projects?: LocalProjectOption[] }>('/api/projects')
      .then((res) => setProjects(res.projects ?? []))
      .catch(() => {})
  }, [])

  const loadRoomDetail = useCallback(async (roomId: string) => {
    if (!roomId) {
      setDetail(null)
      return
    }
    try {
      const res = await deliveryGet<TeamRoomDetail>(
        `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(roomId)}`
      )
      setDetail(res)
    } catch {
      setDetail(null)
    }
  }, [])

  useEffect(() => {
    void loadCatalogs()
  }, [loadCatalogs])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard, liveTick])

  useEffect(() => {
    if (!creatingNew && selectedRoomId) {
      void loadRoomDetail(selectedRoomId)
    }
  }, [creatingNew, loadRoomDetail, selectedRoomId, liveTick])

  const isSelectedActive = useMemo(() => {
    const taskState = detail?.collaboration?.task?.state
    const roundState = detail?.room?.rounds?.at(-1)?.state
    return Boolean(isTaskActive(taskState) || ['queued', 'running'].includes(roundState || ''))
  }, [detail])

  useEffect(() => {
    if (creatingNew || !selectedRoomId || !isSelectedActive) {
      return
    }
    const timer = window.setInterval(() => {
      void loadRoomDetail(selectedRoomId)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [creatingNew, isSelectedActive, loadRoomDetail, selectedRoomId])

  const members = config?.members ?? []
  const enabledMembers = members.filter((m) => m.enabled)

  const handleSend = async (): Promise<void> => {
    const text = composerText.trim()
    if (!text || sending) {
      return
    }
    setSending(true)
    try {
      if (questionTarget) {
        await deliveryMutate(
          `/api/agent-runtimes/team-tasks/${encodeURIComponent(questionTarget.taskId)}/messages`,
          {
            body: {
              correlationId: questionTarget.questionId,
              text,
              accessMode,
              requestId: createNonSecureContextUuid()
            }
          }
        )
        setComposerText('')
        setQuestionTarget(null)
        toast.success('已回复团队问题，协作继续推进')
        if (selectedRoomId) {
          await loadRoomDetail(selectedRoomId)
        }
        await loadDashboard()
        return
      }

      const payload: Record<string, unknown> = {
        text,
        accessMode,
        requestId: createNonSecureContextUuid(),
        ...(config?.revision ? { expectedConfigRevision: config.revision } : {}),
        ...(recipientId !== 'all' ? { memberIds: [recipientId] } : {})
      }
      if (!creatingNew && selectedRoomId) {
        payload.roomId = selectedRoomId
      } else if (newWorkspacePath.trim()) {
        payload.workspacePath = newWorkspacePath.trim()
      }
      const res = await deliveryMutate<TeamRoomDetail>('/api/agent-runtimes/group-chat/messages', {
        body: payload
      })
      setComposerText('')
      if (res?.room?.id) {
        setCreatingNew(false)
        setSelectedRoomId(res.room.id)
        setDetail(res)
      }
      toast.success('已发送给协作团队')
      await loadDashboard()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发送失败')
    } finally {
      setSending(false)
    }
  }

  const handleRenameRoom = async (room: TeamRoomSummary, nextTitle: string): Promise<void> => {
    try {
      await deliveryMutate(
        `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(room.id)}/title`,
        { body: { title: nextTitle, expectedTitle: room.title } }
      )
      toast.success('群聊标题已更新')
      await loadDashboard()
      if (selectedRoomId === room.id) {
        await loadRoomDetail(room.id)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '重命名失败')
    }
  }

  const handleRoomAction = async (
    roomId: string,
    endpoint: 'action' | 'retry' | 'fallback' | 'delete',
    body: Record<string, unknown> = {}
  ): Promise<void> => {
    try {
      const res = await deliveryMutate<TeamRoomDetail>(
        `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(roomId)}/${endpoint}`,
        { body }
      )
      toast.success(
        endpoint === 'delete'
          ? '已删除群聊'
          : endpoint === 'fallback'
            ? '已切换备用模型继续执行'
            : '操作已提交'
      )
      if (endpoint === 'delete') {
        setSelectedRoomId('')
        setDetail(null)
        setQuestionTarget(null)
      } else if (res?.room?.id) {
        setDetail(res)
      }
      await loadDashboard()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '操作失败')
    }
  }

  const handleSaveConfig = async (nextConfig: TeamConfig): Promise<boolean> => {
    setSavingConfig(true)
    try {
      const saved = await deliveryMutate<TeamConfig>('/api/agent-runtimes/group-chat/config', {
        method: 'PUT',
        body: {
          expectedRevision: nextConfig.revision,
          name: nextConfig.name,
          members: nextConfig.members
        }
      })
      if (saved) {
        setConfig(saved)
      }
      toast.success('团队岗位与模型配置已保存')
      await loadDashboard()
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存团队配置失败')
      return false
    } finally {
      setSavingConfig(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
      <TeamRoomSidebar
        rooms={rooms}
        members={members}
        selectedRoomId={selectedRoomId}
        creatingNew={creatingNew}
        onSelectRoom={(id) => {
          setCreatingNew(false)
          setQuestionTarget(null)
          setSelectedRoomId(id)
        }}
        onCreateNew={() => {
          setCreatingNew(true)
          setQuestionTarget(null)
          setDetail(null)
          setDetailsOpen(false)
        }}
        onRenameRoom={handleRenameRoom}
        onDeleteRoom={(id) => void handleRoomAction(id, 'delete')}
        onOpenMembers={() => {
          setInitialMemberId('')
          setMembersModalOpen(true)
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {creatingNew ? (
          <TeamNewRoomLaunchpad
            teamName={config?.name || '研发交付团队'}
            enabledMembers={enabledMembers}
            projects={projects}
            workspacePath={newWorkspacePath}
            onWorkspacePathChange={setNewWorkspacePath}
            onSelectMember={(memberId) => {
              setInitialMemberId(memberId)
              setMembersModalOpen(true)
            }}
            onPickPrompt={(prompt) => {
              setComposerText(prompt)
              textareaRef.current?.focus()
            }}
          />
        ) : (
          <TeamRoomThread
            teamName={config?.name || '研发交付团队'}
            detail={detail}
            loading={loading}
            accessMode={accessMode}
            detailsOpen={detailsOpen}
            activeQuestionId={questionTarget?.questionId}
            onToggleDetails={() => setDetailsOpen((prev) => !prev)}
            onInspectRun={(runId) => {
              setFocusedRunId(runId)
              setDetailsOpen(true)
            }}
            onOpenTeamSettings={() => {
              setInitialMemberId('')
              setMembersModalOpen(true)
            }}
            onReplyQuestion={(target) => {
              setQuestionTarget(target)
              textareaRef.current?.focus()
            }}
            onRoomAction={(id, ep, body) => void handleRoomAction(id, ep, body)}
          />
        )}

        <TeamChatComposer
          textareaRef={textareaRef}
          value={composerText}
          sending={sending}
          recipientId={recipientId}
          accessMode={accessMode}
          enabledMembers={enabledMembers}
          questionTarget={questionTarget}
          onChange={setComposerText}
          onRecipientChange={setRecipientId}
          onAccessModeChange={setAccessMode}
          onCancelQuestion={() => setQuestionTarget(null)}
          onSend={() => void handleSend()}
        />
      </div>

      <TeamRunDetailsDrawer
        open={!creatingNew && detailsOpen}
        task={detail?.collaboration?.task}
        runs={detail?.runs ?? []}
        focusedRunId={focusedRunId}
        onSelectRun={setFocusedRunId}
        onClose={() => setDetailsOpen(false)}
      />

      <TeamMemberModal
        open={membersModalOpen}
        config={config}
        runtimes={runtimes}
        initialMemberId={initialMemberId}
        saving={savingConfig}
        onClose={() => setMembersModalOpen(false)}
        onSave={handleSaveConfig}
      />
    </div>
  )
}
