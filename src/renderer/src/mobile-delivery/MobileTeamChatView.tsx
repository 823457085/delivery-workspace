import React, { useEffect, useState } from 'react'
import { ListTree, Plus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WorkspaceTeamChatCanvas } from '@/components/sidebar/WorkspaceTeamChatCanvas'
import { TeamRoomSidebar } from '@/components/delivery/views/team-chat/TeamRoomSidebar'
import {
  patchTeamChatState,
  performTeamRoomAction,
  refreshTeamDashboard,
  renameTeamRoom,
  selectTeamRoom,
  startNewTeamRoom,
  useTeamChatState
} from '@/components/delivery/lib/team-chat-store'

export function MobileTeamChatView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const store = useTeamChatState()
  const [roomsOpen, setRoomsOpen] = useState(false)

  useEffect(() => {
    void refreshTeamDashboard(true)
  }, [liveTick])

  const activeRoom = store.rooms.find((room) => room.id === store.selectedRoomId)
  const roomTitle = store.creatingNew
    ? '新建团队协作室'
    : activeRoom?.title || store.detail?.room?.title || '选择群聊'

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/40 px-3 py-2">
        <button
          type="button"
          onClick={() => setRoomsOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-left text-xs font-medium text-foreground"
        >
          <ListTree className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{roomTitle}</span>
          <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground">
            {store.rooms.length}
          </span>
        </button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 shrink-0 gap-1 px-2 text-2xs"
          onClick={() => {
            startNewTeamRoom()
            setRoomsOpen(false)
          }}
        >
          <Plus className="size-3.5" />
          新建
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 shrink-0 px-2 text-2xs"
          onClick={() => patchTeamChatState({ initialMemberId: '', membersModalOpen: true })}
        >
          <Users className="size-3.5" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <WorkspaceTeamChatCanvas />
      </div>

      {roomsOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-black/55 backdrop-blur-[1px]"
          onClick={() => setRoomsOpen(false)}
        >
          <div
            className="flex h-full w-[86vw] max-w-[340px] flex-col border-r border-border bg-background shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))]">
              <span className="text-xs font-semibold text-foreground">
                团队协作室（{store.rooms.length}）
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="size-7 p-0"
                onClick={() => setRoomsOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div
              data-mobile-sheet=""
              className="flex min-h-0 flex-1 overflow-hidden [&>aside]:w-full [&>aside]:max-w-none [&>aside]:border-r-0"
            >
              <TeamRoomSidebar
                rooms={store.rooms}
                members={store.config?.members ?? []}
                selectedRoomId={store.selectedRoomId}
                creatingNew={store.creatingNew}
                submittingAction={store.submittingAction}
                onSelectRoom={(roomId) => {
                  selectTeamRoom(roomId)
                  setRoomsOpen(false)
                }}
                onCreateNew={() => {
                  startNewTeamRoom()
                  setRoomsOpen(false)
                }}
                onRenameRoom={renameTeamRoom}
                onDeleteRoom={(id) => void performTeamRoomAction(id, 'delete')}
                onOpenMembers={() => {
                  setRoomsOpen(false)
                  patchTeamChatState({ initialMemberId: '', membersModalOpen: true })
                }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
