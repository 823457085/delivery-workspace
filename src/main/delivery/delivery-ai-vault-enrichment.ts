import type {
  AiVaultListResult,
  AiVaultSession,
  AiVaultSessionPreviewMessage
} from '../../shared/ai-vault/contracts/ai-vault-types'
import { stripDeliveryPromptBoilerplateInline } from '../../shared/delivery/strip-delivery-prompt-boilerplate'
import { deliveryBridgeService } from './delivery-bridge-service'

type DeliveryRuntimeRun = {
  id: string
  conversationId?: string
  sessionId?: string
  provider?: string
  objective?: string
  workspacePath?: string
  updatedAt?: string
  createdAt?: string
}

type DeliveryRuntimeSnapshot = {
  runs?: DeliveryRuntimeRun[]
  conversationTitles?: Record<string, string>
  conversationWorkspaces?: Record<string, string>
}

type DeliverySessionMeta = {
  title: string
  isNamedTitle: boolean
  cleanObjective: string
  conversationId: string
  workspacePath: string
}

type DeliverySessionIndex = {
  bySessionId: Map<string, DeliverySessionMeta>
  byWorkspacePath: Map<string, DeliverySessionMeta>
  fetchedAt: number
}

const INDEX_CACHE_TTL_MS = 60_000
const INDEX_FAILURE_COOLDOWN_MS = 15_000

let cachedIndex: DeliverySessionIndex | null = null
let lastFailedFetchAt = 0
let inflightIndex: Promise<DeliverySessionIndex | null> | null = null

function normalizePath(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/\/+$/, '')
}

function isIsolatedDeliverySessionDir(dirPath: string | null | undefined): boolean {
  const normalized = normalizePath(dirPath)
  return (
    normalized.includes('/.local/data/agent-runtimes/sessions/') ||
    normalized.includes('/.local/data/agent-runtimes/team-workspaces/') ||
    normalized.includes('/.local/data/agent-runtimes/group-workspaces/') ||
    normalized.includes('/delivery-backend-data/data/agent-runtimes/sessions/') ||
    normalized.includes('/delivery-backend-data/data/agent-runtimes/team-workspaces/') ||
    normalized.includes('/delivery-backend-data/data/agent-runtimes/group-workspaces/')
  )
}

export function stripDeliveryPromptBoilerplate(raw: string): string {
  return stripDeliveryPromptBoilerplateInline(raw)
}

function buildDeliverySessionIndex(snapshot: DeliveryRuntimeSnapshot): DeliverySessionIndex {
  const bySessionId = new Map<string, DeliverySessionMeta>()
  const byWorkspacePath = new Map<string, DeliverySessionMeta>()
  const runs = snapshot.runs ?? []
  const titles = snapshot.conversationTitles ?? {}
  const workspaces = snapshot.conversationWorkspaces ?? {}

  const runsByConv = new Map<string, DeliveryRuntimeRun[]>()
  for (const run of runs) {
    const cid = run.conversationId || run.id
    const list = runsByConv.get(cid)
    if (list) {
      list.push(run)
    } else {
      runsByConv.set(cid, [run])
    }
  }

  for (const [cid, convRuns] of runsByConv.entries()) {
    const sorted = [...convRuns].sort((a, b) =>
      (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
    )
    const oldest = sorted.at(-1)
    const latest = sorted[0]
    const customTitle = stripDeliveryPromptBoilerplate(titles[cid] || '')
    const fallbackObjective = stripDeliveryPromptBoilerplate(
      oldest?.objective || latest?.objective || ''
    )
    const title = (customTitle || fallbackObjective).slice(0, 140)
    const ws = normalizePath(workspaces[cid] || latest?.workspacePath || '')
    if (!title) {
      continue
    }
    const meta: DeliverySessionMeta = {
      title,
      isNamedTitle: Boolean(customTitle),
      cleanObjective: fallbackObjective,
      conversationId: cid,
      workspacePath: ws
    }

    for (const run of sorted) {
      const sid = (run.sessionId || '').trim()
      if (sid && !bySessionId.has(sid)) {
        bySessionId.set(sid, meta)
      }
      const runWs = normalizePath(run.workspacePath)
      if (runWs && isIsolatedDeliverySessionDir(runWs) && !byWorkspacePath.has(runWs)) {
        byWorkspacePath.set(runWs, meta)
      }
    }
    if (ws && isIsolatedDeliverySessionDir(ws) && !byWorkspacePath.has(ws)) {
      byWorkspacePath.set(ws, meta)
    }
  }

  return { bySessionId, byWorkspacePath, fetchedAt: Date.now() }
}

async function getDeliverySessionIndex(): Promise<DeliverySessionIndex | null> {
  const now = Date.now()
  if (cachedIndex && now - cachedIndex.fetchedAt < INDEX_CACHE_TTL_MS) {
    return cachedIndex
  }
  if (lastFailedFetchAt > 0 && now - lastFailedFetchAt < INDEX_FAILURE_COOLDOWN_MS) {
    return cachedIndex
  }
  if (inflightIndex) {
    return inflightIndex
  }
  inflightIndex = (async () => {
    try {
      const res = await deliveryBridgeService.request<DeliveryRuntimeSnapshot>(
        {
          path: '/api/agent-runtimes?status=0',
          method: 'GET',
          timeoutMs: 2500
        },
        { skipAutoStart: true }
      )
      if (!res.ok || !res.data || typeof res.data !== 'object') {
        lastFailedFetchAt = Date.now()
        return cachedIndex
      }
      lastFailedFetchAt = 0
      cachedIndex = buildDeliverySessionIndex(res.data)
      return cachedIndex
    } catch {
      lastFailedFetchAt = Date.now()
      return cachedIndex
    } finally {
      inflightIndex = null
    }
  })()
  return inflightIndex
}

function cleanPreviewMessages(
  messages: AiVaultSessionPreviewMessage[]
): AiVaultSessionPreviewMessage[] {
  let changed = false
  const next = messages.map((msg) => {
    if (msg.role !== 'user') {
      return msg
    }
    const cleaned = stripDeliveryPromptBoilerplate(msg.text)
    if (cleaned && cleaned !== msg.text) {
      changed = true
      return { ...msg, text: cleaned }
    }
    return msg
  })
  return changed ? next : messages
}

function enrichSingleSession(
  session: AiVaultSession,
  index: DeliverySessionIndex | null
): AiVaultSession {
  const cwd = normalizePath(session.cwd)
  const meta =
    index?.bySessionId.get(session.sessionId) ??
    (isIsolatedDeliverySessionDir(cwd) ? index?.byWorkspacePath.get(cwd) : undefined)

  const cleanedCurrentTitle = stripDeliveryPromptBoilerplate(session.title)
  const nextTitle = meta?.title || cleanedCurrentTitle || session.title
  const nextTitleKind = meta?.isNamedTitle ? 'named' : session.titleKind
  const nextFirstPrompt =
    typeof session.firstUserPrompt === 'string'
      ? stripDeliveryPromptBoilerplate(session.firstUserPrompt) || session.firstUserPrompt
      : session.firstUserPrompt
  const nextLastPrompt =
    typeof session.lastUserPrompt === 'string'
      ? stripDeliveryPromptBoilerplate(session.lastUserPrompt) || session.lastUserPrompt
      : session.lastUserPrompt
  const nextPreviews = cleanPreviewMessages(session.previewMessages)

  if (
    nextTitle === session.title &&
    nextTitleKind === session.titleKind &&
    nextFirstPrompt === session.firstUserPrompt &&
    nextLastPrompt === session.lastUserPrompt &&
    nextPreviews === session.previewMessages
  ) {
    return session
  }

  return {
    ...session,
    title: nextTitle,
    ...(nextTitleKind ? { titleKind: nextTitleKind } : {}),
    ...(nextFirstPrompt !== undefined ? { firstUserPrompt: nextFirstPrompt } : {}),
    ...(nextLastPrompt !== undefined ? { lastUserPrompt: nextLastPrompt } : {}),
    previewMessages: nextPreviews
  }
}

export function stripDeliveryBoilerplateFromSessions(sessions: AiVaultSession[]): AiVaultSession[] {
  let mutated = false
  const next = sessions.map((session) => {
    const cleaned = enrichSingleSession(session, cachedIndex)
    if (cleaned !== session) {
      mutated = true
    }
    return cleaned
  })
  return mutated ? next : sessions
}

export function stripDeliveryBoilerplateFromListResult(
  result: AiVaultListResult
): AiVaultListResult {
  const sessions = stripDeliveryBoilerplateFromSessions(result.sessions)
  return sessions === result.sessions ? result : { ...result, sessions }
}

export async function enrichAiVaultWithDeliveryMetadata(
  result: AiVaultListResult
): Promise<AiVaultListResult> {
  if (!result.sessions || result.sessions.length === 0) {
    return result
  }
  const index = await getDeliverySessionIndex()
  let mutated = false
  const sessions = result.sessions.map((session) => {
    const next = enrichSingleSession(session, index)
    if (next !== session) {
      mutated = true
    }
    return next
  })
  return mutated ? { ...result, sessions } : result
}
