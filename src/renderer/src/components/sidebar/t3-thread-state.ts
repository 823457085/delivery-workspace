import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  getDeliveryProjectCatalogSnapshot,
  makeProjectBadge,
  normalizeProjectFsPath,
  resolveDeliveryProjectForPath,
  type DeliveryProjectGroup
} from '../delivery/lib/delivery-project-catalog'

export type LeftSidebarWorkspaceTab = 'sessions' | 'team' | 'projects'
export type WorkspaceMainSurface = 'orca' | 'team'
export type ThreadLayoutMode = 'timeline' | 'grouped'

const TAB_STORAGE_KEY = 'orca-delivery:left-sidebar-tab:v2'
const LAYOUT_STORAGE_KEY = 'orca-delivery:t3-thread-layout:v1'
const PINNED_STORAGE_KEY = 'orca-delivery:t3-pinned-threads:v1'
const SETTLED_STORAGE_KEY = 'orca-delivery:t3-settled-threads:v1'

function readString(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore storage errors
  }
}

function readSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) {
      return new Set()
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set()
  } catch {
    return new Set()
  }
}

function writeSet(key: string, set: Set<string>): void {
  writeString(key, JSON.stringify([...set].slice(-500)))
}

function parseSavedTab(raw: string | null): LeftSidebarWorkspaceTab {
  if (raw === 'team' || raw === 'projects') {
    return raw
  }
  return 'sessions'
}

type T3SidebarStoreState = {
  tab: LeftSidebarWorkspaceTab
  surface: WorkspaceMainSurface
  layoutMode: ThreadLayoutMode
  pinnedIds: ReadonlySet<string>
  settledIds: ReadonlySet<string>
  sideChatOpen: boolean
}

const initialTab = parseSavedTab(readString(TAB_STORAGE_KEY))

let state: T3SidebarStoreState = {
  tab: initialTab,
  surface: initialTab === 'team' ? 'team' : 'orca',
  layoutMode: readString(LAYOUT_STORAGE_KEY) === 'grouped' ? 'grouped' : 'timeline',
  pinnedIds: readSet(PINNED_STORAGE_KEY),
  settledIds: readSet(SETTLED_STORAGE_KEY),
  sideChatOpen: false
}

const listeners = new Set<() => void>()

function emit(next: T3SidebarStoreState): void {
  state = next
  for (const listener of listeners) {
    listener()
  }
}

export function setLeftSidebarWorkspaceTab(
  tab: LeftSidebarWorkspaceTab,
  surfaceOverride?: WorkspaceMainSurface
): void {
  const nextSurface: WorkspaceMainSurface =
    surfaceOverride ?? (tab === 'team' ? 'team' : tab === 'sessions' ? 'orca' : state.surface)
  if (state.tab === tab && state.surface === nextSurface) {
    return
  }
  writeString(TAB_STORAGE_KEY, tab)
  emit({ ...state, tab, surface: nextSurface })
}

export function setWorkspaceMainSurface(surface: WorkspaceMainSurface): void {
  if (state.surface === surface) {
    return
  }
  emit({ ...state, surface })
}

export function getWorkspaceMainSurface(): WorkspaceMainSurface {
  return state.surface
}

export function setT3SideChatOpen(sideChatOpen: boolean): void {
  if (state.sideChatOpen === sideChatOpen) {
    return
  }
  emit({ ...state, sideChatOpen })
}

export function toggleT3SideChatOpen(): void {
  emit({ ...state, sideChatOpen: !state.sideChatOpen })
}

export function isIsolatedDeliveryCwd(rawPath: string | null | undefined): boolean {
  const normalized = normalizeProjectFsPath(rawPath)
  return (
    !normalized ||
    normalized.includes('/.local/data/agent-runtimes/') ||
    normalized.includes('/delivery-backend-data/data/agent-runtimes/')
  )
}

export function setT3ThreadLayoutMode(layoutMode: ThreadLayoutMode): void {
  if (state.layoutMode === layoutMode) {
    return
  }
  writeString(LAYOUT_STORAGE_KEY, layoutMode)
  emit({ ...state, layoutMode })
}

export function toggleT3ThreadPinned(sessionId: string): void {
  const next = new Set(state.pinnedIds)
  if (next.has(sessionId)) {
    next.delete(sessionId)
  } else {
    next.add(sessionId)
  }
  writeSet(PINNED_STORAGE_KEY, next)
  emit({ ...state, pinnedIds: next })
}

export function toggleT3ThreadSettled(sessionId: string, title?: string): void {
  const next = new Set(state.settledIds)
  const settling = !next.has(sessionId)
  if (settling) {
    next.add(sessionId)
  } else {
    next.delete(sessionId)
  }
  writeSet(SETTLED_STORAGE_KEY, next)
  emit({ ...state, settledIds: next })

  toast(settling ? '已归档会话' : '已重新打开会话', {
    description: title ? title.slice(0, 60) : undefined,
    duration: 5000,
    action: {
      label: '撤销',
      onClick: () => {
        const undo = new Set(state.settledIds)
        if (settling) {
          undo.delete(sessionId)
        } else {
          undo.add(sessionId)
        }
        writeSet(SETTLED_STORAGE_KEY, undo)
        emit({ ...state, settledIds: undo })
      }
    }
  })
}

export function useT3SidebarState(): T3SidebarStoreState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state
  )
}

export function useLeftSidebarWorkspaceTab(): LeftSidebarWorkspaceTab {
  return useT3SidebarState().tab
}

export function useWorkspaceMainSurface(): WorkspaceMainSurface {
  return useT3SidebarState().surface
}

export function useT3SideChatOpen(): boolean {
  return useT3SidebarState().sideChatOpen
}

export type ThreadProjectMeta = {
  key: string
  name: string
  badge: string
}

export function resolveThreadProjectMeta(
  session: AiVaultSession,
  repos: readonly Repo[],
  catalogGroups: readonly DeliveryProjectGroup[] = getDeliveryProjectCatalogSnapshot().projects
): ThreadProjectMeta {
  const cwd = normalizeProjectFsPath(session.cwd)
  if (!cwd) {
    return { key: 'scratch', name: '通用对话', badge: '通用' }
  }
  if (isIsolatedDeliveryCwd(cwd)) {
    return { key: 'delivery-sessions', name: '通用对话', badge: '通用' }
  }
  const catalogMatch = resolveDeliveryProjectForPath(cwd, catalogGroups)
  if (catalogMatch) {
    return { key: catalogMatch.key, name: catalogMatch.name, badge: catalogMatch.badge }
  }
  let bestRepo: Repo | null = null
  for (const repo of repos) {
    const repoPath = normalizeProjectFsPath(repo.path)
    if (!repoPath || repo.kind === 'folder') {
      continue
    }
    if (cwd === repoPath || cwd.startsWith(`${repoPath}/`)) {
      if (!bestRepo || repoPath.length > bestRepo.path.length) {
        bestRepo = repo
      }
    }
  }
  if (bestRepo) {
    const name = bestRepo.displayName || bestRepo.path.split('/').at(-1) || 'project'
    return { key: bestRepo.path, name, badge: makeProjectBadge(name) }
  }
  const segments = cwd.split('/').filter(Boolean)
  const leaf = segments.at(-1) || cwd
  return { key: cwd, name: leaf, badge: makeProjectBadge(leaf) }
}

export function buildPortableHandoffBrief(session: AiVaultSession): string {
  const snippets = session.previewMessages
    .slice(-4)
    .map((m) => `[${m.role}] ${m.text.slice(0, 280)}`)
    .join('\n')
  return [
    `【便携交接 / Portable Handoff】请接续原会话（原执行器：${session.agent}${session.model ? ` / ${session.model}` : ''}）继续推进：`,
    `原主题：${session.title}`,
    session.cwd ? `工作目录：${session.cwd}` : '',
    snippets ? `\n最近上下文摘要：\n${snippets}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

export function formatRelativeTimeShort(iso: string | null | undefined): string {
  if (!iso) {
    return ''
  }
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) {
    return ''
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) {
    return '刚刚'
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return `${diffMin}m`
  }
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) {
    return `${diffHour}h`
  }
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) {
    return `${diffDay}d`
  }
  return `${Math.floor(diffDay / 30)}mo`
}
