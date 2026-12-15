import { useSyncExternalStore } from 'react'
import { normalizeProjectFsPath } from '@/components/delivery/lib/delivery-project-catalog'

export {
  ensureRightSidebarScopeForPath,
  findExistingWorktreeScopeForPath,
  type ResolvedRightSidebarScope
} from './right-sidebar-multi-project-scope'

export const RIGHT_SIDEBAR_ALL_SESSION_PROJECTS = '__all__'

export type SessionReportedPaths = {
  touchedFiles: readonly string[]
  referencedPaths: readonly string[]
}

type ReporterRecord = {
  ownerWorktreeId: string
  tabId: string | null
  files: readonly string[]
  referencedPaths: readonly string[]
  visible: boolean
}

type MultiProjectStoreState = {
  sessionPathsByWorktree: Readonly<Record<string, SessionReportedPaths>>
  inspectedTargetByWorktree: Readonly<Record<string, string | null>>
}

const EMPTY_SESSION_PATHS: SessionReportedPaths = {
  touchedFiles: [],
  referencedPaths: []
}

const reporters = new Map<string, ReporterRecord>()
const lastActiveReporterByWorktree = new Map<string, string>()
const listeners = new Set<() => void>()

let snapshot: MultiProjectStoreState = {
  sessionPathsByWorktree: {},
  inspectedTargetByWorktree: {}
}

function emit(next: MultiProjectStoreState): void {
  snapshot = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function areStringArraysEqual(a: readonly string[] | undefined, b: readonly string[]): boolean {
  if (!a || a.length !== b.length) {
    return false
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false
    }
  }
  return true
}

function recomputeSessionPathsForWorktree(ownerWorktreeId: string): void {
  const visibleReporters: ReporterRecord[] = []
  for (const record of reporters.values()) {
    if (record.ownerWorktreeId === ownerWorktreeId && record.visible) {
      visibleReporters.push(record)
    }
  }

  let activeRecords: ReporterRecord[] = visibleReporters
  if (activeRecords.length === 0) {
    const lastKey = lastActiveReporterByWorktree.get(ownerWorktreeId)
    const fallback = lastKey ? reporters.get(lastKey) : undefined
    if (fallback && fallback.ownerWorktreeId === ownerWorktreeId) {
      activeRecords = [fallback]
    }
  }

  const mergedFiles = new Set<string>()
  const mergedRefs = new Set<string>()
  for (const record of activeRecords) {
    for (const file of record.files) {
      if (file) {
        mergedFiles.add(file)
      }
    }
    for (const ref of record.referencedPaths) {
      if (ref) {
        mergedRefs.add(ref)
      }
    }
  }
  const nextFiles = Array.from(mergedFiles).sort()
  const nextRefs = Array.from(mergedRefs).sort()
  const prev = snapshot.sessionPathsByWorktree[ownerWorktreeId]
  if (
    prev &&
    areStringArraysEqual(prev.touchedFiles, nextFiles) &&
    areStringArraysEqual(prev.referencedPaths, nextRefs)
  ) {
    return
  }
  const nextMap = { ...snapshot.sessionPathsByWorktree }
  if (nextFiles.length === 0 && nextRefs.length === 0) {
    delete nextMap[ownerWorktreeId]
  } else {
    nextMap[ownerWorktreeId] = { touchedFiles: nextFiles, referencedPaths: nextRefs }
  }
  emit({ ...snapshot, sessionPathsByWorktree: nextMap })
}

export function reportNativeChatTouchedFiles(
  reporterKey: string,
  ownerWorktreeId: string,
  files: readonly string[],
  referencedPaths: readonly string[],
  visible: boolean,
  tabId: string | null = null
): void {
  const prev = reporters.get(reporterKey)
  const normalizedFiles = Array.from(new Set(files.filter(Boolean))).sort()
  const normalizedRefs = Array.from(new Set(referencedPaths.filter(Boolean))).sort()
  const unchanged =
    prev &&
    prev.ownerWorktreeId === ownerWorktreeId &&
    prev.tabId === tabId &&
    prev.visible === visible &&
    areStringArraysEqual(prev.files, normalizedFiles) &&
    areStringArraysEqual(prev.referencedPaths, normalizedRefs)
  if (unchanged) {
    return
  }
  reporters.set(reporterKey, {
    ownerWorktreeId,
    tabId,
    files: normalizedFiles,
    referencedPaths: normalizedRefs,
    visible
  })
  if (visible) {
    lastActiveReporterByWorktree.set(ownerWorktreeId, reporterKey)
  }
  recomputeSessionPathsForWorktree(ownerWorktreeId)
  if (prev && prev.ownerWorktreeId !== ownerWorktreeId) {
    recomputeSessionPathsForWorktree(prev.ownerWorktreeId)
  }
}

export function deactivateNativeChatTouchedFiles(reporterKey: string): void {
  const prev = reporters.get(reporterKey)
  if (!prev || !prev.visible) {
    return
  }
  reporters.set(reporterKey, { ...prev, visible: false })
  recomputeSessionPathsForWorktree(prev.ownerWorktreeId)
}

export function clearNativeChatTouchedFiles(reporterKey: string): void {
  const prev = reporters.get(reporterKey)
  if (!prev) {
    return
  }
  reporters.delete(reporterKey)
  if (lastActiveReporterByWorktree.get(prev.ownerWorktreeId) === reporterKey) {
    lastActiveReporterByWorktree.delete(prev.ownerWorktreeId)
  }
  recomputeSessionPathsForWorktree(prev.ownerWorktreeId)
}

export function pruneClosedRightSidebarReporters(
  ownerWorktreeId: string,
  openTabIds: ReadonlySet<string>
): void {
  let removed = false
  for (const [key, record] of reporters.entries()) {
    if (
      record.ownerWorktreeId === ownerWorktreeId &&
      record.tabId !== null &&
      !openTabIds.has(record.tabId)
    ) {
      reporters.delete(key)
      if (lastActiveReporterByWorktree.get(ownerWorktreeId) === key) {
        lastActiveReporterByWorktree.delete(ownerWorktreeId)
      }
      removed = true
    }
  }
  if (removed) {
    recomputeSessionPathsForWorktree(ownerWorktreeId)
  }
}

export function setRightSidebarInspectedProject(
  ownerWorktreeId: string,
  target: string | null
): void {
  const cleanTarget =
    target === null || target === RIGHT_SIDEBAR_ALL_SESSION_PROJECTS
      ? target
      : normalizeProjectFsPath(target) || null
  const prev = snapshot.inspectedTargetByWorktree[ownerWorktreeId] ?? null
  if (prev === cleanTarget) {
    return
  }
  const nextMap = { ...snapshot.inspectedTargetByWorktree }
  if (cleanTarget === null) {
    delete nextMap[ownerWorktreeId]
  } else {
    nextMap[ownerWorktreeId] = cleanTarget
  }
  emit({ ...snapshot, inspectedTargetByWorktree: nextMap })
}

export function getRightSidebarSessionPathsSnapshot(
  ownerWorktreeId: string | null
): SessionReportedPaths {
  return ownerWorktreeId
    ? (snapshot.sessionPathsByWorktree[ownerWorktreeId] ?? EMPTY_SESSION_PATHS)
    : EMPTY_SESSION_PATHS
}

export function getRightSidebarInspectedProjectSnapshot(
  ownerWorktreeId: string | null
): string | null {
  return ownerWorktreeId ? (snapshot.inspectedTargetByWorktree[ownerWorktreeId] ?? null) : null
}

export function useRightSidebarSessionPaths(ownerWorktreeId: string | null): SessionReportedPaths {
  return useSyncExternalStore(subscribe, () => getRightSidebarSessionPathsSnapshot(ownerWorktreeId))
}

export function useRightSidebarInspectedProject(ownerWorktreeId: string | null): string | null {
  return useSyncExternalStore(subscribe, () =>
    getRightSidebarInspectedProjectSnapshot(ownerWorktreeId)
  )
}

export function resetRightSidebarMultiProjectStoreForTests(): void {
  reporters.clear()
  lastActiveReporterByWorktree.clear()
  emit({ sessionPathsByWorktree: {}, inspectedTargetByWorktree: {} })
}
