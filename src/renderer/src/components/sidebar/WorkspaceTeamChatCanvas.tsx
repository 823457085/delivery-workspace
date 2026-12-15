import React, { useEffect, useMemo, useRef } from 'react'
import { subscribeDeliveryStream } from '../delivery/lib/delivery-client'
import { useDeliveryProjectCatalog } from '../delivery/lib/delivery-project-catalog'
import {
  isSelectedTeamRoomActive,
  loadTeamRoomDetail,
  loadTeamRuntimes,
  mentionTeamMemberInComposer,
  patchTeamChatState,
  performTeamRoomAction,
  refreshTeamDashboard,
  saveTeamMemberConfig,
  sendTeamChatMessage,
  submitTeamPlanAction,
  submitTeamTaskDecision,
  toggleTeamRecipient,
  useTeamChatState
} from '../delivery/lib/team-chat-store'
import { TeamRoomThread } from '../delivery/views/TeamRoomThread'
import { TeamNewRoomLaunchpad } from '../delivery/views/team-chat/TeamNewRoomLaunchpad'
import { TeamChatComposer } from '../delivery/views/team-chat/TeamChatComposer'
import { TeamRunDetailsDrawer } from '../delivery/views/team-chat/TeamRunDetailsDrawer'
import { TeamMemberModal } from '../delivery/views/team-chat/TeamMemberModal'
import type { LocalProjectOption } from '../delivery/views/team-chat/team-chat-types'

export function WorkspaceTeamChatCanvas(): React.JSX.Element {
  const store = useTeamChatState()
  const { projects: catalogProjects } = useDeliveryProjectCatalog()
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const projectOptions = useMemo<LocalProjectOption[]>(
    () =>
      catalogProjects.map((group) => ({
        path: group.primaryPath,
        displayName: group.name,
        projectName: group.name
      })),
    [catalogProjects]
  )

  useEffect(() => {
    void loadTeamRuntimes()
    void refreshTeamDashboard()
    let timer: ReturnType<typeof setTimeout> | null = null
    const bump = (): void => {
      if (timer) {
        return
      }
      timer = setTimeout(() => {
        timer = null
        void refreshTeamDashboard(true)
      }, 650)
    }
    const offWorkspace = subscribeDeliveryStream('workspace', bump)
    return () => {
      offWorkspace()
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [])

  const isSelectedActive = useMemo(() => isSelectedTeamRoomActive(store.detail), [store.detail])

  useEffect(() => {
    if (store.creatingNew || !store.selectedRoomId || !isSelectedActive) {
      return
    }
    const timer = window.setInterval(() => {
      void loadTeamRoomDetail(store.selectedRoomId)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [isSelectedActive, store.creatingNew, store.selectedRoomId])

  const enabledMembers = useMemo(
    () => (store.config?.members ?? []).filter((m) => m.enabled),
    [store.config?.members]
  )

  const handleMentionMember = (member: { id: string; name: string }): void => {
    mentionTeamMemberInComposer(member)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  return (
    <div
      className="flex min-h-0 flex-1 overflow-hidden bg-background"
      data-unified-team-chat-canvas=""
    >
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {store.creatingNew ? (
          <TeamNewRoomLaunchpad
            teamName={store.config?.name || '研发交付团队'}
            enabledMembers={enabledMembers}
            recipientIds={store.recipientIds}
            projects={projectOptions}
            workspacePath={store.newWorkspacePath}
            onWorkspacePathChange={(next) => patchTeamChatState({ newWorkspacePath: next })}
            onToggleRecipient={toggleTeamRecipient}
            onEditMembers={(memberId) =>
              patchTeamChatState({ initialMemberId: memberId || '', membersModalOpen: true })
            }
            onPickPrompt={(prompt, suggestedMemberIds) => {
              const validIds = (suggestedMemberIds ?? []).filter((id) =>
                enabledMembers.some((m) => m.id === id)
              )
              patchTeamChatState({
                composerText: prompt,
                recipientIds: validIds
              })
              textareaRef.current?.focus()
            }}
          />
        ) : (
          <TeamRoomThread
            teamName={store.config?.name || '研发交付团队'}
            detail={store.detail}
            loading={store.loading}
            submittingAction={store.submittingAction}
            accessMode={store.accessMode}
            detailsOpen={store.detailsOpen}
            activeQuestionId={store.questionTarget?.questionId}
            onToggleDetails={() => patchTeamChatState({ detailsOpen: !store.detailsOpen })}
            onInspectRun={(runId) => patchTeamChatState({ focusedRunId: runId, detailsOpen: true })}
            onOpenTeamSettings={() =>
              patchTeamChatState({ initialMemberId: '', membersModalOpen: true })
            }
            onReplyQuestion={(target) => {
              patchTeamChatState({ questionTarget: target })
              textareaRef.current?.focus()
            }}
            onMentionMember={handleMentionMember}
            onPlanAction={(taskId, planRev, act) => void submitTeamPlanAction(taskId, planRev, act)}
            onTaskDecision={(taskId, act, nodeId) =>
              void submitTeamTaskDecision(taskId, act, nodeId)
            }
            onRoomAction={(id, ep, body) => void performTeamRoomAction(id, ep, body)}
          />
        )}

        <TeamChatComposer
          textareaRef={textareaRef}
          value={store.composerText}
          sending={store.sending}
          submittingAction={store.submittingAction}
          roomIsActive={!store.creatingNew && isSelectedActive}
          recipientIds={store.recipientIds}
          accessMode={store.accessMode}
          enabledMembers={enabledMembers}
          questionTarget={store.questionTarget}
          onChange={(next) => patchTeamChatState({ composerText: next })}
          onRecipientIdsChange={(next) => patchTeamChatState({ recipientIds: next })}
          onAccessModeChange={(next) => patchTeamChatState({ accessMode: next })}
          onCancelQuestion={() => patchTeamChatState({ questionTarget: null })}
          onStopRoom={
            !store.creatingNew && store.selectedRoomId
              ? () =>
                  void performTeamRoomAction(store.selectedRoomId, 'action', { action: 'cancel' })
              : undefined
          }
          onSend={() => void sendTeamChatMessage()}
        />
      </div>

      <TeamRunDetailsDrawer
        open={!store.creatingNew && store.detailsOpen}
        task={store.detail?.collaboration?.task}
        runs={store.detail?.runs ?? []}
        focusedRunId={store.focusedRunId}
        onSelectRun={(runId) => patchTeamChatState({ focusedRunId: runId })}
        onClose={() => patchTeamChatState({ detailsOpen: false })}
      />

      <TeamMemberModal
        open={store.membersModalOpen}
        config={store.config}
        runtimes={store.runtimes}
        initialMemberId={store.initialMemberId}
        saving={store.savingConfig}
        onClose={() => patchTeamChatState({ membersModalOpen: false })}
        onSave={saveTeamMemberConfig}
      />
    </div>
  )
}
