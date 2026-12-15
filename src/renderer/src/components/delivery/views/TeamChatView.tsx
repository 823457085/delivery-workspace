import React, { useEffect } from 'react'
import { WorkspaceTeamChatCanvas } from '@/components/sidebar/WorkspaceTeamChatCanvas'
import { TeamRoomSidebar } from './team-chat/TeamRoomSidebar'
import {
  patchTeamChatState,
  performTeamRoomAction,
  refreshTeamDashboard,
  renameTeamRoom,
  selectTeamRoom,
  startNewTeamRoom,
  useTeamChatState
} from '../lib/team-chat-store'

export function TeamChatView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const store = useTeamChatState()

  useEffect(() => {
    void refreshTeamDashboard(true)
  }, [liveTick])

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
      <TeamRoomSidebar
        rooms={store.rooms}
        members={store.config?.members ?? []}
        selectedRoomId={store.selectedRoomId}
        creatingNew={store.creatingNew}
        submittingAction={store.submittingAction}
        onSelectRoom={selectTeamRoom}
        onCreateNew={() => startNewTeamRoom()}
        onRenameRoom={renameTeamRoom}
        onDeleteRoom={(id) => void performTeamRoomAction(id, 'delete')}
        onOpenMembers={() => patchTeamChatState({ initialMemberId: '', membersModalOpen: true })}
      />
      <WorkspaceTeamChatCanvas />
    </div>
  )
}
