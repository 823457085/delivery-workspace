export type WorkspaceCleanupRule = {
  path: string
  deleteAt: string
  status: 'scheduled' | 'blocked' | 'deleted'
  message?: string
  checkedAt?: string
}

export type WorkspaceRemovalPreview = {
  path: string
  revision: string
  eligible: boolean
  requiresDiscardChanges?: true
  canSchedule: boolean
  reason?: string
  ignoredFiles?: string[]
  sensitiveIgnoredFiles?: string[]
  rule?: WorkspaceCleanupRule
}

export type WorkspaceTrashItem = {
  id: string
  originalPath: string
  name: string
  linked: boolean
  deletedAt: string
  expiresAt: string
  ignoredFiles: string[]
  restorable: boolean
}

export function getWorkspaceFolderName(workspacePath: string): string {
  const normalized = workspacePath.trim().replace(/[\\/]+$/, '')
  if (!normalized) {
    return ''
  }
  const parts = normalized.split(/[\\/]/)
  return parts.at(-1) ?? ''
}

export function formatWorkspaceDeadline(iso: string): string {
  const timestamp = Date.parse(iso)
  if (!Number.isFinite(timestamp)) {
    return iso
  }
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false })
}

export function toDateTimeLocalValue(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function buildDeleteWorkspacePayload(
  preview: WorkspaceRemovalPreview,
  confirmName: string
): {
  path: string
  revision: string
  confirmName: string
  discardChanges?: true
} | null {
  const expectedName = getWorkspaceFolderName(preview.path)
  if (!preview.revision || !expectedName || confirmName !== expectedName) {
    return null
  }
  if (!preview.eligible && !preview.requiresDiscardChanges) {
    return null
  }
  return {
    path: preview.path,
    revision: preview.revision,
    confirmName,
    ...(preview.requiresDiscardChanges ? { discardChanges: true as const } : {})
  }
}

export function buildScheduleWorkspacePayload(
  preview: WorkspaceRemovalPreview,
  deleteAtLocal: string,
  confirmName: string,
  nowMs: number = Date.now()
): {
  path: string
  revision: string
  deleteAt: string
  confirmName: string
} | null {
  const expectedName = getWorkspaceFolderName(preview.path)
  if (!preview.canSchedule || !preview.revision || !expectedName || confirmName !== expectedName) {
    return null
  }
  const parsed = new Date(deleteAtLocal)
  if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= nowMs) {
    return null
  }
  return {
    path: preview.path,
    revision: preview.revision,
    deleteAt: parsed.toISOString(),
    confirmName
  }
}

export function pickNextProjectPathAfterRemoval(
  projects: readonly { path: string; projectId?: string }[],
  removedPath: string
): string {
  const removedIndex = projects.findIndex((item) => item.path === removedPath)
  const removedItem = removedIndex !== -1 ? projects[removedIndex] : undefined
  if (removedItem?.projectId) {
    const sibling = projects.find(
      (item) => item.projectId === removedItem.projectId && item.path !== removedPath
    )
    if (sibling) {
      return sibling.path
    }
  }
  const remaining = projects.filter((item) => item.path !== removedPath)
  if (remaining.length === 0) {
    return ''
  }
  if (removedIndex !== -1) {
    return remaining[Math.min(removedIndex, remaining.length - 1)]?.path ?? ''
  }
  return remaining[0]?.path ?? ''
}
