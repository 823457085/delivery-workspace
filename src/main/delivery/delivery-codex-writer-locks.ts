import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type {
  DeliveryExternalCodexHolderKind,
  DeliveryExternalCodexLock
} from '../../shared/delivery/delivery-ipc-types'

const execFileAsync = promisify(execFile)
const CACHE_TTL_MS = 2500
const MAX_LOCK_FILES = 128

export type ProcessTableEntry = {
  pid: number
  ppid: number
  command: string
}

export type LockHolderMatch = {
  threadId: string
  pid: number
  lockPath: string
}

export type ClassifiedLockHolder = DeliveryExternalCodexLock & {
  isOwnApp: boolean
}

export function parseLsofLockMatches(stdout: string): LockHolderMatch[] {
  const matches: LockHolderMatch[] = []
  const seen = new Set<string>()
  let currentPid: number | null = null

  for (const rawLine of stdout.split(/\r?\n/)) {
    if (!rawLine) {
      continue
    }
    const tag = rawLine[0]
    const value = rawLine.slice(1)
    if (tag === 'p') {
      const parsed = Number.parseInt(value, 10)
      currentPid = Number.isInteger(parsed) && parsed > 0 ? parsed : null
      continue
    }
    if (tag === 'n' && currentPid !== null) {
      const base = path.basename(value)
      if (!base.endsWith('.lock') || base.startsWith('.')) {
        continue
      }
      const threadId = base.slice(0, -'.lock'.length)
      if (!threadId) {
        continue
      }
      const dedupeKey = `${threadId}:${currentPid}`
      if (seen.has(dedupeKey)) {
        continue
      }
      seen.add(dedupeKey)
      matches.push({ threadId, pid: currentPid, lockPath: value })
    }
  }
  return matches
}

export function parseProcessTable(stdout: string): Map<number, ProcessTableEntry> {
  const table = new Map<number, ProcessTableEntry>()
  for (const rawLine of stdout.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(rawLine)
    if (!match) {
      continue
    }
    const pid = Number.parseInt(match[1], 10)
    const ppid = Number.parseInt(match[2], 10)
    if (Number.isInteger(pid) && Number.isInteger(ppid)) {
      table.set(pid, { pid, ppid, command: match[3].trim() })
    }
  }
  return table
}

export function classifyCodexLockHolder(options: {
  match: LockHolderMatch
  processTable: ReadonlyMap<number, ProcessTableEntry>
  ownPid: number
  detectedAt?: string
}): ClassifiedLockHolder {
  const { match, processTable, ownPid } = options
  const detectedAt = options.detectedAt ?? new Date().toISOString()
  const entry = processTable.get(match.pid)
  const parentPid = entry?.ppid ?? null

  const ancestry: ProcessTableEntry[] = []
  const visited = new Set<number>()
  let cursor: number | undefined = match.pid
  for (let depth = 0; depth < 8 && cursor !== undefined && cursor > 1; depth += 1) {
    if (visited.has(cursor)) {
      break
    }
    visited.add(cursor)
    const node = processTable.get(cursor)
    if (!node) {
      break
    }
    ancestry.push(node)
    cursor = node.ppid
  }

  const ownCommandMatches = (cmd: string): boolean =>
    cmd.includes('/Applications/Delivery Workspace.app') || cmd.includes('orca-provider-exec')

  const ancestorCommands = ancestry
    .slice(1)
    .map((node) => node.command)
    .join('\n')
  const allCommands = ancestry.map((node) => node.command).join('\n')
  const selfCommand = entry?.command ?? ''
  const isDeliveryWebParent = /\bnode\b.*server\/index\.ts|delivery-backend/i.test(ancestorCommands)

  const isOwnApp =
    ancestry.some((node) => node.pid === ownPid || ownCommandMatches(node.command)) &&
    !isDeliveryWebParent

  let holderKind: DeliveryExternalCodexHolderKind = 'other'
  let holderLabel = `其他 Codex 进程（PID ${match.pid}）`

  if (isOwnApp) {
    holderKind = 'other'
    holderLabel = '当前应用内另一窗口或会话'
  } else if (/\bcodex\b.*--no-daemon/i.test(selfCommand)) {
    holderKind = 'codex-cli'
    holderLabel = '终端 Codex CLI'
  } else if (isDeliveryWebParent) {
    holderKind = 'delivery-web'
    holderLabel = 'Delivery Web 服务（5288 后台）'
  } else if (
    /Codex \(Aperitif\)|Codex\.app|ChatGPT\.app\/Contents\/Frameworks/i.test(allCommands)
  ) {
    holderKind = 'codex-desktop'
    holderLabel = 'ChatGPT / Codex 桌面端'
  } else if (
    /\b(zsh|bash|fish|sh|Terminal\.app|iTerm|WezTerm|kitty|Ghostty|tmux)\b/i.test(ancestorCommands)
  ) {
    holderKind = 'codex-cli'
    holderLabel = '终端 Codex CLI'
  } else if (/ChatGPT\.app/i.test(allCommands)) {
    holderKind = 'codex-desktop'
    holderLabel = 'ChatGPT / Codex 桌面端'
  }

  const detail = isOwnApp
    ? `当前应用内的另一个窗口或标签页（PID ${match.pid}）正在占用此会话`
    : `${holderLabel}（PID ${match.pid}）正在占用写入锁`

  return {
    threadId: match.threadId,
    pid: match.pid,
    parentPid,
    holderKind,
    holderLabel,
    detail,
    lockPath: match.lockPath,
    detectedAt,
    isOwnApp
  }
}

function resolveCodexLockDir(): string {
  const codexHome = process.env.CODEX_HOME?.trim() || path.join(os.homedir(), '.codex')
  return path.join(codexHome, 'thread-writer-locks')
}

async function runLsofOnPaths(paths: string[]): Promise<string> {
  if (paths.length === 0 || process.platform === 'win32') {
    return ''
  }
  try {
    const { stdout } = await execFileAsync('lsof', ['-F', 'pn', '--', ...paths], {
      timeout: 2500,
      maxBuffer: 1024 * 1024
    })
    return stdout
  } catch (error) {
    // lsof exits with code 1 when no process holds any of the given files; keep partial stdout if present.
    const stdout = (error as { stdout?: unknown })?.stdout
    return typeof stdout === 'string' ? stdout : ''
  }
}

async function readProcessTable(): Promise<Map<number, ProcessTableEntry>> {
  if (process.platform === 'win32') {
    return new Map()
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,ppid=,command='], {
      timeout: 2000,
      maxBuffer: 4 * 1024 * 1024
    })
    return parseProcessTable(stdout)
  } catch {
    return new Map()
  }
}

async function scanAllCodexWriterLocks(targetThreadId?: string): Promise<ClassifiedLockHolder[]> {
  if (process.platform === 'win32') {
    return []
  }
  const lockDir = resolveCodexLockDir()
  let lockPaths: string[] = []
  if (targetThreadId) {
    const safeId = path.basename(targetThreadId.trim())
    if (!safeId || safeId.includes('..')) {
      return []
    }
    const candidate = path.join(lockDir, `${safeId}.lock`)
    try {
      const stat = await fs.stat(candidate)
      if (stat.isFile()) {
        lockPaths = [candidate]
      }
    } catch {
      return []
    }
  } else {
    try {
      const entries = await fs.readdir(lockDir)
      lockPaths = entries
        .filter((name) => name.endsWith('.lock') && !name.startsWith('.'))
        .slice(0, MAX_LOCK_FILES)
        .map((name) => path.join(lockDir, name))
    } catch {
      return []
    }
  }
  if (lockPaths.length === 0) {
    return []
  }
  const lsofOutput = await runLsofOnPaths(lockPaths)
  const matches = parseLsofLockMatches(lsofOutput)
  if (matches.length === 0) {
    return []
  }
  const processTable = await readProcessTable()
  const detectedAt = new Date().toISOString()
  return matches.map((match) =>
    classifyCodexLockHolder({ match, processTable, ownPid: process.pid, detectedAt })
  )
}

let cachedAtMs = 0
let cachedExternalLocks: Record<string, DeliveryExternalCodexLock> = {}
let inflightScan: Promise<Record<string, DeliveryExternalCodexLock>> | null = null

export async function listExternalCodexWriterLocks(
  forceRefresh = false
): Promise<Record<string, DeliveryExternalCodexLock>> {
  const now = Date.now()
  if (!forceRefresh && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedExternalLocks
  }
  if (inflightScan) {
    return inflightScan
  }
  inflightScan = (async () => {
    const holders = await scanAllCodexWriterLocks()
    const next: Record<string, DeliveryExternalCodexLock> = {}
    for (const holder of holders) {
      if (holder.isOwnApp) {
        continue
      }
      const { isOwnApp: _ignored, ...publicLock } = holder
      next[holder.threadId] = publicLock
    }
    cachedExternalLocks = next
    cachedAtMs = Date.now()
    return next
  })().finally(() => {
    inflightScan = null
  })
  return inflightScan
}

export async function describeCodexWriterLockHolder(
  threadId: string
): Promise<ClassifiedLockHolder | null> {
  const holders = await scanAllCodexWriterLocks(threadId)
  return holders.find((item) => !item.isOwnApp) ?? holders[0] ?? null
}
