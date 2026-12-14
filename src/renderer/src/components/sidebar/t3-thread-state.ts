import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { Repo } from '../../../../shared/repository/repo-types'

export type LeftSidebarWorkspaceTab = 'sessions' | 'projects'
export type ThreadLayoutMode = 'timeline' | 'grouped'

const TAB_STORAGE_KEY = 'orca-delivery:left-sidebar-tab:v1'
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

type T3SidebarStoreState = {
  tab: LeftSidebarWorkspaceTab
  layoutMode: ThreadLayoutMode
  pinnedIds: ReadonlySet<string>
  settledIds: ReadonlySet<string>
}

let state: T3SidebarStoreState = {
  tab: readString(TAB_STORAGE_KEY) === 'projects' ? 'projects' : 'sessions',
  layoutMode: readString(LAYOUT_STORAGE_KEY) === 'grouped' ? 'grouped' : 'timeline',
  pinnedIds: readSet(PINNED_STORAGE_KEY),
  settledIds: readSet(SETTLED_STORAGE_KEY)
}

const listeners = new Set<() => void>()

function emit(next: T3SidebarStoreState): void {
  state = next
  for (const listener of listeners) {
    listener()
  }
}

export function setLeftSidebarWorkspaceTab(tab: LeftSidebarWorkspaceTab): void {
  if (state.tab === tab) {
    return
  }
  writeString(TAB_STORAGE_KEY, tab)
  emit({ ...state, tab })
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

export type ThreadProjectMeta = {
  key: string
  name: string
  badge: string
}

function makeBadge(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, ' ').trim()
  if (!cleaned) {
    return 'WS'
  }
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return cleaned.slice(0, 2).toUpperCase()
}

export function resolveThreadProjectMeta(
  session: AiVaultSession,
  repos: readonly Repo[]
): ThreadProjectMeta {
  const cwd = (session.cwd ?? '').trim().replace(/\/+$/, '')
  if (!cwd) {
    return { key: 'scratch', name: '临时会话', badge: 'SC' }
  }
  if (cwd.includes('/.local/data/agent-runtimes/')) {
    return { key: 'delivery-sessions', name: 'Delivery 工作台', badge: 'DW' }
  }
  let bestRepo: Repo | null = null
  for (const repo of repos) {
    const repoPath = repo.path.trim().replace(/\/+$/, '')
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
    return { key: bestRepo.path, name, badge: makeBadge(name) }
  }
  const segments = cwd.split('/').filter(Boolean)
  const leaf = segments.at(-1) || cwd
  return { key: cwd, name: leaf, badge: makeBadge(leaf) }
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
