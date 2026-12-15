import { useSyncExternalStore } from 'react'

export type UnifiedNewSessionMode = 'chat' | 'team' | 'race'

export type UnifiedNewSessionModalState = {
  open: boolean
  openSeq: number
  mode: UnifiedNewSessionMode
  projectPath: string
  projectName: string
  prompt: string
}

let modalState: UnifiedNewSessionModalState = {
  open: false,
  openSeq: 0,
  mode: 'chat',
  projectPath: '',
  projectName: '',
  prompt: ''
}

const listeners = new Set<() => void>()

function emit(next: UnifiedNewSessionModalState): void {
  modalState = next
  for (const listener of listeners) {
    listener()
  }
}

export function openUnifiedNewSessionModal(options?: {
  mode?: UnifiedNewSessionMode
  projectPath?: string
  projectName?: string
  prompt?: string
}): void {
  emit({
    open: true,
    openSeq: modalState.openSeq + 1,
    mode: options?.mode ?? 'chat',
    projectPath: options?.projectPath ?? '',
    projectName: options?.projectName ?? '',
    prompt: options?.prompt ?? ''
  })
}

export function closeUnifiedNewSessionModal(): void {
  if (!modalState.open) {
    return
  }
  emit({ ...modalState, open: false })
}

export function setUnifiedNewSessionMode(mode: UnifiedNewSessionMode): void {
  if (modalState.mode === mode) {
    return
  }
  emit({ ...modalState, mode })
}

export function useUnifiedNewSessionModalState(): UnifiedNewSessionModalState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => modalState
  )
}
