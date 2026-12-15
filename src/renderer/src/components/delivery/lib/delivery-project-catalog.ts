import { useEffect, useSyncExternalStore } from 'react'
import { deliveryGet } from './delivery-client'

export type RawSourceProject = {
  id?: string
  name?: string
  displayName?: string
  repository?: string
  path?: string
  branch?: string
  clean?: boolean
}

export type DeliveryCheckout = {
  path: string
  branch: string
  clean: boolean
  displayName: string
  repository: string
  folderName: string
  isTaskWorktree: boolean
}

export type DeliveryProjectGroup = {
  key: string
  name: string
  badge: string
  repository: string
  primaryPath: string
  primaryBranch: string
  clean: boolean
  hasRealMainCheckout: boolean
  checkouts: DeliveryCheckout[]
}

type CatalogSnapshot = {
  projects: DeliveryProjectGroup[]
  loading: boolean
  loaded: boolean
}

let snapshot: CatalogSnapshot = {
  projects: [],
  loading: false,
  loaded: false
}

let inflight: Promise<DeliveryProjectGroup[]> | null = null
const listeners = new Set<() => void>()

function emit(next: CatalogSnapshot): void {
  snapshot = next
  for (const listener of listeners) {
    listener()
  }
}

export function normalizeProjectFsPath(raw: string | undefined | null): string {
  return (raw ?? '').trim().replace(/\/+$/, '')
}

export function folderBasename(rawPath: string | undefined | null): string {
  const clean = normalizeProjectFsPath(rawPath)
  return clean ? clean.split('/').findLast(Boolean) || clean : ''
}

export function makeProjectBadge(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, ' ').trim()
  if (!cleaned) {
    return 'PR'
  }
  const firstCjk = cleaned.match(/[\u4e00-\u9fa5]/)?.[0]
  if (firstCjk) {
    return firstCjk
  }
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return cleaned.slice(0, 2).toUpperCase()
}

/**
 * Detect temporary / task-generated git worktrees so we never register or promote
 * random-suffixed task directories (e.g. `apex-602-izRqaK`, `APEX-455-20261013`)
 * as top-level primary projects.
 */
export function isTaskWorktreePath(rawPath: string | undefined | null): boolean {
  const normalized = normalizeProjectFsPath(rawPath)
  if (!normalized) {
    return false
  }
  if (
    normalized.includes('-tasks/') ||
    normalized.includes('/outputs/') ||
    normalized.includes('/.local/data/') ||
    normalized.includes('/delivery-backend-data/') ||
    normalized.includes('/.data/') ||
    normalized.includes('/var/folders/')
  ) {
    return true
  }
  const leaf = folderBasename(normalized)
  if (
    /^[a-z]+-\d+-[A-Za-z0-9]{5,}$/i.test(leaf) ||
    /^[A-Z]+-\d+-\d{8}/i.test(leaf) ||
    /-\d{8}(?:-\d{6})?$/.test(leaf) ||
    /preserved-local/i.test(leaf) ||
    /worktree$/i.test(leaf)
  ) {
    return true
  }
  return false
}

function repoTailName(repository: string): string {
  const clean = repository
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  return clean ? clean.split('/').findLast(Boolean) || clean : ''
}

function checkoutScore(item: DeliveryCheckout, repoTail: string): number {
  let score = 0
  if (!item.isTaskWorktree) {
    score += 100
  }
  if (repoTail && item.folderName.toLowerCase() === repoTail.toLowerCase()) {
    score += 60
  }
  if (/^(main|master|pre|dev|prod|release)$/i.test(item.branch)) {
    score += 25
  }
  if (item.clean) {
    score += 5
  }
  score -= Math.min(40, item.path.split('/').length * 2)
  return score
}

export function buildDeliveryProjectGroups(
  rawList: readonly RawSourceProject[]
): DeliveryProjectGroup[] {
  const byKey = new Map<string, DeliveryCheckout[]>()
  const seenPaths = new Set<string>()

  for (const raw of rawList) {
    const path = normalizeProjectFsPath(raw.path)
    if (!path || seenPaths.has(path)) {
      continue
    }
    if (
      path.includes('/.local/data/') ||
      path.includes('/delivery-backend-data/') ||
      path.includes('/var/folders/')
    ) {
      continue
    }
    seenPaths.add(path)
    const repository = (raw.repository ?? '').trim()
    const key = repository || path
    const checkout: DeliveryCheckout = {
      path,
      branch: (raw.branch ?? '').trim() || 'HEAD',
      clean: raw.clean !== false,
      displayName: (raw.displayName ?? raw.name ?? '').trim(),
      repository,
      folderName: folderBasename(path),
      isTaskWorktree: isTaskWorktreePath(path)
    }
    const list = byKey.get(key)
    if (list) {
      list.push(checkout)
    } else {
      byKey.set(key, [checkout])
    }
  }

  const groups: DeliveryProjectGroup[] = []
  for (const [key, list] of byKey.entries()) {
    const repoTail = repoTailName(list[0].repository)
    const sorted = [...list].sort((a, b) => checkoutScore(b, repoTail) - checkoutScore(a, repoTail))
    const primary = sorted[0]
    const namedDisplay = sorted.find((c) => c.displayName)?.displayName || ''
    const name = namedDisplay || repoTail || primary.folderName || key
    groups.push({
      key,
      name,
      badge: makeProjectBadge(name),
      repository: primary.repository,
      primaryPath: primary.path,
      primaryBranch: primary.branch,
      clean: primary.clean,
      hasRealMainCheckout: !primary.isTaskWorktree,
      checkouts: sorted
    })
  }

  return groups.sort((a, b) => {
    if (a.hasRealMainCheckout !== b.hasRealMainCheckout) {
      return a.hasRealMainCheckout ? -1 : 1
    }
    if (a.checkouts.length !== b.checkouts.length) {
      return b.checkouts.length - a.checkouts.length
    }
    return a.name.localeCompare(b.name, 'zh-CN')
  })
}

export async function refreshDeliveryProjectCatalog(
  force = false
): Promise<DeliveryProjectGroup[]> {
  if (!force && snapshot.loaded && snapshot.projects.length > 0) {
    return snapshot.projects
  }
  if (inflight) {
    return inflight
  }
  emit({ ...snapshot, loading: true })
  inflight = (async () => {
    try {
      const res = await deliveryGet<{ projects?: RawSourceProject[] }>('/api/source/projects')
      const grouped = buildDeliveryProjectGroups(res.projects ?? [])
      emit({ projects: grouped, loading: false, loaded: true })
      return grouped
    } catch {
      emit({ ...snapshot, loading: false, loaded: true })
      return snapshot.projects
    } finally {
      inflight = null
    }
  })()
  return inflight
}

export function getDeliveryProjectCatalogSnapshot(): CatalogSnapshot {
  return snapshot
}

export function useDeliveryProjectCatalog(): CatalogSnapshot {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => snapshot
  )
  useEffect(() => {
    if (!current.loaded && !current.loading) {
      void refreshDeliveryProjectCatalog()
    }
  }, [current.loaded, current.loading])
  return current
}

export function resolveDeliveryProjectForPath(
  rawPath: string | undefined | null,
  groups: readonly DeliveryProjectGroup[] = snapshot.projects
): DeliveryProjectGroup | null {
  const target = normalizeProjectFsPath(rawPath)
  if (!target) {
    return null
  }
  let bestGroup: DeliveryProjectGroup | null = null
  let bestLen = 0
  for (const group of groups) {
    for (const checkout of group.checkouts) {
      if (target === checkout.path || target.startsWith(`${checkout.path}/`)) {
        if (checkout.path.length > bestLen) {
          bestLen = checkout.path.length
          bestGroup = group
        }
      }
    }
  }
  return bestGroup
}
