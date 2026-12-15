import {
  buildDeleteWorkspacePayload,
  getWorkspaceFolderName,
  type WorkspaceRemovalPreview
} from './workspace-removal-helpers'

export type BatchWorkspaceItemStatus =
  | 'scanning'
  | 'ready'
  | 'dirty'
  | 'blocked'
  | 'error'
  | 'deleting'
  | 'deleted'
  | 'failed'
  | 'skipped'

export type BatchWorkspaceEntry = {
  path: string
  displayName: string
  folderName: string
  branch: string
  clean: boolean
  changed: number
  status: BatchWorkspaceItemStatus
  included: boolean
  preview: WorkspaceRemovalPreview | null
  errorMessage?: string
}

export type BatchWorkspaceSummary = {
  total: number
  scanning: number
  ready: number
  dirty: number
  blocked: number
  error: number
  deleting: number
  deleted: number
  failed: number
  skipped: number
  executableCount: number
  dirtyExecutableCount: number
}

export function classifyBatchPreview(
  preview: WorkspaceRemovalPreview | null,
  errorMessage?: string
): {
  status: 'ready' | 'dirty' | 'blocked' | 'error'
  included: boolean
  errorMessage?: string
} {
  if (errorMessage || !preview) {
    return {
      status: 'error',
      included: false,
      errorMessage: errorMessage || '工作区状态校验失败'
    }
  }
  if (preview.eligible) {
    return { status: 'ready', included: true }
  }
  if (preview.requiresDiscardChanges) {
    return { status: 'dirty', included: true }
  }
  return { status: 'blocked', included: false }
}

export function getExecutableBatchEntries(
  entries: readonly BatchWorkspaceEntry[],
  includeDirty: boolean
): BatchWorkspaceEntry[] {
  return entries.filter((entry) => {
    if (!entry.included || !entry.preview) {
      return false
    }
    if (entry.status === 'ready') {
      return true
    }
    if (includeDirty && entry.status === 'dirty') {
      return true
    }
    return false
  })
}

export function buildBatchDeletePayload(entry: BatchWorkspaceEntry): {
  path: string
  revision: string
  confirmName: string
  discardChanges?: true
} | null {
  if (!entry.preview) {
    return null
  }
  const folderName = getWorkspaceFolderName(entry.preview.path || entry.path)
  return buildDeleteWorkspacePayload(entry.preview, folderName)
}

export function summarizeBatchEntries(
  entries: readonly BatchWorkspaceEntry[],
  includeDirty: boolean
): BatchWorkspaceSummary {
  const summary: BatchWorkspaceSummary = {
    total: entries.length,
    scanning: 0,
    ready: 0,
    dirty: 0,
    blocked: 0,
    error: 0,
    deleting: 0,
    deleted: 0,
    failed: 0,
    skipped: 0,
    executableCount: 0,
    dirtyExecutableCount: 0
  }
  for (const entry of entries) {
    summary[entry.status] += 1
    if (entry.included && entry.preview) {
      if (entry.status === 'ready') {
        summary.executableCount += 1
      } else if (includeDirty && entry.status === 'dirty') {
        summary.executableCount += 1
        summary.dirtyExecutableCount += 1
      }
    }
  }
  return summary
}

export function togglePathSelection(selected: readonly string[], targetPath: string): string[] {
  if (selected.includes(targetPath)) {
    return selected.filter((item) => item !== targetPath)
  }
  return [...selected, targetPath]
}

export function toggleRangeSelection(
  selected: readonly string[],
  visiblePaths: readonly string[],
  anchorPath: string | null,
  targetPath: string
): string[] {
  if (!anchorPath) {
    return togglePathSelection(selected, targetPath)
  }
  const anchorIndex = visiblePaths.indexOf(anchorPath)
  const targetIndex = visiblePaths.indexOf(targetPath)
  if (anchorIndex === -1 || targetIndex === -1) {
    return togglePathSelection(selected, targetPath)
  }
  const start = Math.min(anchorIndex, targetIndex)
  const end = Math.max(anchorIndex, targetIndex)
  const rangePaths = visiblePaths.slice(start, end + 1)
  const shouldSelect = !selected.includes(targetPath)
  const nextSet = new Set(selected)
  for (const item of rangePaths) {
    if (shouldSelect) {
      nextSet.add(item)
    } else {
      nextSet.delete(item)
    }
  }
  return [...nextSet]
}

export function toggleSelectAllVisible(
  selected: readonly string[],
  visiblePaths: readonly string[]
): string[] {
  if (visiblePaths.length === 0) {
    return [...selected]
  }
  const selectedSet = new Set(selected)
  const allVisibleSelected = visiblePaths.every((item) => selectedSet.has(item))
  if (allVisibleSelected) {
    const visibleSet = new Set(visiblePaths)
    return selected.filter((item) => !visibleSet.has(item))
  }
  const next = [...selected]
  for (const item of visiblePaths) {
    if (!selectedSet.has(item)) {
      selectedSet.add(item)
      next.push(item)
    }
  }
  return next
}

export function toggleSelectCleanVisible(
  selected: readonly string[],
  visibleProjects: readonly { path: string; clean: boolean }[]
): string[] {
  const cleanVisiblePaths = visibleProjects.filter((item) => item.clean).map((item) => item.path)
  if (cleanVisiblePaths.length === 0) {
    return [...selected]
  }
  const visibleSet = new Set(visibleProjects.map((item) => item.path))
  const selectedVisible = selected.filter((item) => visibleSet.has(item))
  const cleanSet = new Set(cleanVisiblePaths)
  const alreadyMatchesCleanOnly =
    selectedVisible.length === cleanVisiblePaths.length &&
    selectedVisible.every((item) => cleanSet.has(item))
  const outsideVisible = selected.filter((item) => !visibleSet.has(item))
  if (alreadyMatchesCleanOnly) {
    return outsideVisible
  }
  return [...outsideVisible, ...cleanVisiblePaths]
}

export function pruneSelectedPaths(
  selected: readonly string[],
  validPaths: ReadonlySet<string>
): string[] {
  const next = selected.filter((item) => validPaths.has(item))
  return next.length === selected.length ? [...selected] : next
}

export function pickNextProjectPathAfterBatchRemoval(
  projects: readonly { path: string; projectId?: string }[],
  removedPaths: readonly string[],
  currentSelectedPath: string
): string {
  if (removedPaths.length === 0) {
    return currentSelectedPath
  }
  const removedSet = new Set(removedPaths)
  if (
    currentSelectedPath &&
    !removedSet.has(currentSelectedPath) &&
    projects.some((item) => item.path === currentSelectedPath)
  ) {
    return currentSelectedPath
  }
  const referenceIndex = projects.findIndex((item) => item.path === currentSelectedPath)
  const fallbackIndex =
    referenceIndex !== -1 ? referenceIndex : projects.findIndex((item) => removedSet.has(item.path))
  const referenceItem = fallbackIndex !== -1 ? projects[fallbackIndex] : undefined
  const remaining = projects.filter((item) => !removedSet.has(item.path))
  if (remaining.length === 0) {
    return ''
  }
  if (referenceItem?.projectId) {
    const sibling = remaining.find((item) => item.projectId === referenceItem.projectId)
    if (sibling) {
      return sibling.path
    }
  }
  if (fallbackIndex !== -1) {
    return remaining[Math.min(fallbackIndex, remaining.length - 1)]?.path ?? ''
  }
  return remaining[0]?.path ?? ''
}

export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
  shouldStop?: () => boolean
): Promise<void> {
  if (items.length === 0) {
    return
  }
  const workerCount = Math.max(1, Math.min(Math.floor(limit), items.length))
  let nextIndex = 0
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        if (shouldStop?.()) {
          return
        }
        const index = nextIndex
        nextIndex += 1
        const item = items[index]
        if (item !== undefined) {
          await worker(item, index)
        }
      }
    })
  )
}
