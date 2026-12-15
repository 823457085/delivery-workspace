import { useSyncExternalStore } from 'react'
import { deliveryGet } from './delivery-client'
import { isTaskActive } from '../views/team-chat/team-chat-helpers'
import type {
  QuestionReplyTarget,
  TeamAccessMode,
  TeamConfig,
  TeamMember,
  TeamRoomDetail,
  TeamRoomSummary,
  TeamRuntimeOption
} from '../views/team-chat/team-chat-types'

export type TeamChatStoreState = {
  loading: boolean
  loaded: boolean
  config: TeamConfig | null
  rooms: TeamRoomSummary[]
  runtimes: TeamRuntimeOption[]
  selectedRoomId: string
  detail: TeamRoomDetail | null
  creatingNew: boolean
  newWorkspacePath: string
  composerText: string
  recipientIds: string[]
  accessMode: TeamAccessMode
  questionTarget: QuestionReplyTarget | null
  sending: boolean
  submittingAction: boolean
  membersModalOpen: boolean
  initialMemberId: string
  savingConfig: boolean
  detailsOpen: boolean
  focusedRunId: string
}

let state: TeamChatStoreState = {
  loading: false,
  loaded: false,
  config: null,
  rooms: [],
  runtimes: [],
  selectedRoomId: '',
  detail: null,
  creatingNew: false,
  newWorkspacePath: '',
  composerText: '',
  recipientIds: [],
  accessMode: 'full',
  questionTarget: null,
  sending: false,
  submittingAction: false,
  membersModalOpen: false,
  initialMemberId: '',
  savingConfig: false,
  detailsOpen: false,
  focusedRunId: ''
}

const listeners = new Set<() => void>()
let dashboardInflight: Promise<void> | null = null
let dashboardPendingResync = false
let dashboardSeq = 0
let detailSeq = 0
let runtimesLoaded = false

export function getTeamChatState(): TeamChatStoreState {
  return state
}

export function patchTeamChatState(patch: Partial<TeamChatStoreState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) {
    listener()
  }
}

export function useTeamChatState(): TeamChatStoreState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state
  )
}

export function isSelectedTeamRoomActive(detail: TeamRoomDetail | null = state.detail): boolean {
  const taskState = detail?.collaboration?.task?.state
  const roundState = detail?.room?.rounds?.at(-1)?.state
  return Boolean(isTaskActive(taskState) || ['queued', 'running'].includes(roundState || ''))
}

export async function loadTeamRuntimes(force = false): Promise<void> {
  if (runtimesLoaded && !force) {
    return
  }
  try {
    const res = await deliveryGet<{ runtimes?: TeamRuntimeOption[] }>('/api/agent-runtimes/status')
    const nextRuntimes = res.runtimes ?? []
    if (nextRuntimes.length > 0) {
      runtimesLoaded = true
    }
    patchTeamChatState({ runtimes: nextRuntimes })
  } catch {
    // ignore transient backend startup errors
  }
}

export async function loadTeamRoomDetail(roomId: string): Promise<void> {
  const seq = ++detailSeq
  if (!roomId) {
    patchTeamChatState({ detail: null })
    return
  }
  try {
    const res = await deliveryGet<TeamRoomDetail>(
      `/api/agent-runtimes/group-chat/rooms/${encodeURIComponent(roomId)}`
    )
    if (seq === detailSeq && state.selectedRoomId === roomId && !state.creatingNew) {
      patchTeamChatState({ detail: res })
    }
  } catch {
    if (seq === detailSeq && state.selectedRoomId === roomId && state.detail?.room?.id !== roomId) {
      patchTeamChatState({ detail: null })
    }
  }
}

export async function refreshTeamDashboard(silent = false): Promise<void> {
  if (dashboardInflight) {
    dashboardPendingResync = true
    return dashboardInflight
  }
  if (!silent && !state.loaded) {
    patchTeamChatState({ loading: true })
  }
  const seq = ++dashboardSeq
  dashboardInflight = (async () => {
    try {
      const gcRes = await deliveryGet<{ config?: TeamConfig; rooms?: TeamRoomSummary[] }>(
        '/api/agent-runtimes/group-chat'
      )
      if (seq !== dashboardSeq) {
        return
      }
      const nextRooms = gcRes.rooms ?? []
      const nextSelected =
        state.selectedRoomId && nextRooms.some((r) => r.id === state.selectedRoomId)
          ? state.selectedRoomId
          : state.creatingNew
            ? ''
            : nextRooms[0]?.id || ''
      const nextConfig =
        gcRes.config && JSON.stringify(gcRes.config) !== JSON.stringify(state.config)
          ? gcRes.config
          : undefined
      patchTeamChatState({
        loading: false,
        loaded: true,
        ...(nextConfig ? { config: nextConfig } : {}),
        rooms: nextRooms,
        selectedRoomId: nextSelected,
        ...(!state.creatingNew && !nextSelected ? { detail: null } : {})
      })
      if (!state.creatingNew && nextSelected) {
        await loadTeamRoomDetail(nextSelected)
      }
    } catch {
      patchTeamChatState({ loading: false, loaded: true })
    } finally {
      dashboardInflight = null
      if (dashboardPendingResync) {
        dashboardPendingResync = false
        void refreshTeamDashboard(true)
      }
    }
  })()
  return dashboardInflight
}

export function selectTeamRoom(roomId: string): void {
  patchTeamChatState({
    creatingNew: false,
    questionTarget: null,
    recipientIds: [],
    selectedRoomId: roomId,
    detailsOpen: false
  })
  void loadTeamRoomDetail(roomId)
}

export function startNewTeamRoom(workspacePath?: string): void {
  patchTeamChatState({
    creatingNew: true,
    questionTarget: null,
    recipientIds: [],
    detail: null,
    detailsOpen: false,
    ...(workspacePath !== undefined ? { newWorkspacePath: workspacePath } : {})
  })
}

export function toggleTeamRecipient(memberId: string): void {
  const exists = state.recipientIds.includes(memberId)
  patchTeamChatState({
    recipientIds: exists
      ? state.recipientIds.filter((id) => id !== memberId)
      : [...state.recipientIds, memberId]
  })
}

export function mentionTeamMemberInComposer(member: Pick<TeamMember, 'id' | 'name'>): void {
  const members = state.config?.members ?? []
  const isEnabled = members.length === 0 || members.some((m) => m.id === member.id && m.enabled)
  if (!isEnabled) {
    return
  }
  const nextRecipients = state.recipientIds.includes(member.id)
    ? state.recipientIds
    : [...state.recipientIds, member.id]
  const mentionTag = `@${member.name}`
  const current = state.composerText
  const nextText = current.includes(mentionTag)
    ? current
    : `${current ? `${current.trimEnd()} ` : ''}${mentionTag} `
  patchTeamChatState({
    recipientIds: nextRecipients,
    composerText: nextText,
    questionTarget: null
  })
}

export {
  performTeamRoomAction,
  renameTeamRoom,
  saveTeamMemberConfig,
  sendTeamChatMessage,
  submitTeamPlanAction,
  submitTeamTaskDecision
} from './team-chat-actions'
