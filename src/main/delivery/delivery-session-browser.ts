import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { BotToolServer } from '../../shared/bot-tools'
import { resolveEmbeddedDataRoot } from './delivery-embedded-host'

export const DELIVERY_BROWSER_MCP_NAME = 'delivery_browser'

export type PreparedDeliverySessionBrowser = {
  server: BotToolServer
  instructions: string
  configPath: string
  socketDirectory: string
  cdpEndpoint: string
}

export type PrepareDeliverySessionBrowserOptions = {
  sessionId: string
  dataRoot?: string
  agentBrowserBin?: string | null
  cdpEndpoint?: string | null
  socketSearchDir?: string
  uid?: number
  env?: NodeJS.ProcessEnv
}

type CachedEntry = {
  expiresAt: number
  value: Promise<PreparedDeliverySessionBrowser | null>
}

const SESSION_CACHE_TTL_MS = 10_000
const SOCKET_REQUEST_TIMEOUT_MS = 900
const preparedBySession = new Map<string, CachedEntry>()

const hashHex = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 24)

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

export function isLoopbackWsEndpoint(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false
  }
  try {
    const parsed = new URL(value.trim())
    return (
      (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') &&
      (parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '::1')
    )
  } catch {
    return false
  }
}

async function findExecutable(candidates: readonly string[]): Promise<string | null> {
  for (const candidate of candidates) {
    if (!candidate || !path.isAbsolute(candidate)) {
      continue
    }
    try {
      await fs.access(candidate, constants.X_OK)
      if ((await fs.stat(candidate)).isFile()) {
        return candidate
      }
    } catch {
      // Try next candidate path.
    }
  }
  return null
}

export async function resolveAgentBrowserBinary(
  env: NodeJS.ProcessEnv = process.env
): Promise<string | null> {
  if (env.DELIVERY_AGENT_BROWSER_BIN?.trim()) {
    return findExecutable([env.DELIVERY_AGENT_BROWSER_BIN.trim()])
  }
  const pathEntries = String(env.PATH || '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) => path.join(dir, 'agent-browser'))
  return findExecutable([
    '/opt/homebrew/bin/agent-browser',
    '/usr/local/bin/agent-browser',
    ...pathEntries
  ])
}

async function requestTaskEndpointFromSocket(socketPath: string): Promise<string | null> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        socketPath,
        path: '/task-endpoint',
        method: 'GET',
        agent: false,
        signal: AbortSignal.timeout(SOCKET_REQUEST_TIMEOUT_MS)
      },
      (res) => {
        res.setEncoding('utf8')
        let body = ''
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 4096) {
            req.destroy()
            resolve(null)
          }
        })
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(null)
            return
          }
          try {
            const parsed: unknown = JSON.parse(body)
            resolve(isLoopbackWsEndpoint(parsed) ? parsed.trim() : null)
          } catch {
            resolve(null)
          }
        })
        res.on('error', () => resolve(null))
      }
    )
    req.on('error', () => resolve(null))
    req.end()
  })
}

/**
 * Discovers an already-authorized Delivery Chrome connection socket owned by the current user
 * and asks it for a local CDP relay endpoint (never triggers a new Chrome authorization popup).
 */
export async function resolveDeliveryChromeTaskEndpoint(options?: {
  socketSearchDir?: string
  uid?: number
}): Promise<string | null> {
  if (process.platform !== 'darwin') {
    return null
  }
  const uid = options?.uid ?? process.getuid?.()
  if (typeof uid !== 'number') {
    return null
  }
  const searchDir = options?.socketSearchDir ?? '/tmp'
  const prefix = `delivery-chrome-${uid}-`
  let entries: string[]
  try {
    entries = await fs.readdir(searchDir)
  } catch {
    return null
  }
  const candidates: { socketPath: string; mtimeMs: number }[] = []
  for (const name of entries) {
    if (!name.startsWith(prefix)) {
      continue
    }
    const dirPath = path.join(searchDir, name)
    try {
      const dirStat = await fs.lstat(dirPath)
      if (!dirStat.isDirectory() || dirStat.isSymbolicLink() || dirStat.uid !== uid) {
        continue
      }
      if ((dirStat.mode & 0o077) !== 0) {
        continue
      }
      const socketPath = path.join(dirPath, 'control.sock')
      const sockStat = await fs.lstat(socketPath)
      if (!sockStat.isSocket() || sockStat.uid !== uid) {
        continue
      }
      candidates.push({ socketPath, mtimeMs: sockStat.mtimeMs })
    } catch {
      // Ignore vanished or inaccessible socket directories.
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const candidate of candidates) {
    const endpoint = await requestTaskEndpointFromSocket(candidate.socketPath)
    if (endpoint) {
      return endpoint
    }
  }
  return null
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 })
  const stat = await fs.lstat(directory)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`Invalid browser runtime directory: ${directory}`)
  }
  await fs.chmod(directory, 0o700)
}

function buildDeliverySessionBrowserInstructions(): string {
  return [
    '## 浏览器验证与查看能力',
    '- **日常 Chrome（`delivery_browser` MCP 工具，已连接并沿用日常 Chrome 登录态）**：需要访问已登录的业务系统（如本地/测试环境页面、Apex、商家端、Jira、Confluence）或查看真实页面渲染、读取 DOM 快照、点击交互与截图时，**优先直接使用 `delivery_browser` MCP 工具**（每个会话自动绑定独立标签页 `pinTab`）。不要把 Codex App 私有 `node_repl`/Chrome 插件的断连提示误判为浏览器不可用，也不要在项目仓库里创建临时 HTML 探针文件绕路验证。',
    '- **应用内置浏览器（`orca-cli` 技能）与后台窗口控制（`orca-computer-use` 技能）**：需要把网页直接开在 Delivery Workspace 内置分屏浏览器中预览时，使用 `"$ORCA_CLI_COMMAND"`（参考 `orca-cli` 技能）；需要对本机其他桌面应用窗口做 GUI 控制时使用 `orca-computer-use` 技能。'
  ].join('\n')
}

export async function prepareDeliverySessionBrowser(
  options: PrepareDeliverySessionBrowserOptions
): Promise<PreparedDeliverySessionBrowser | null> {
  const sessionId = options.sessionId.trim()
  if (!sessionId) {
    return null
  }
  const binary =
    options.agentBrowserBin !== undefined
      ? options.agentBrowserBin
      : await resolveAgentBrowserBinary(options.env)
  if (!binary) {
    return null
  }
  const cdpEndpoint =
    options.cdpEndpoint !== undefined
      ? options.cdpEndpoint
      : await resolveDeliveryChromeTaskEndpoint({
          socketSearchDir: options.socketSearchDir,
          uid: options.uid
        })
  if (!cdpEndpoint || !isLoopbackWsEndpoint(cdpEndpoint)) {
    return null
  }

  const dataRoot = options.dataRoot ?? resolveEmbeddedDataRoot()
  const baseDir = path.join(dataRoot, 'agent-browser')
  const configDir = path.join(baseDir, 'configs')
  const uid = options.uid ?? process.getuid?.() ?? 'local'
  // Keep macOS Unix socket path well under the 104-byte SUN_LEN limit.
  const socketParent = path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', `dwb-${uid}`)
  const socketDirectory = path.join(socketParent, 'orca')
  for (const dir of [baseDir, configDir, socketParent, socketDirectory]) {
    await ensurePrivateDirectory(dir)
  }

  const scope = hashHex(`orca-session:${cdpEndpoint}:${sessionId}`)
  const configPath = path.join(configDir, `${scope}.json`)
  const payload = {
    session: `dw-${scope}`,
    namespace: 'orca',
    idleTimeout: '30m',
    cdp: cdpEndpoint,
    pinTab: true
  }
  const tempPath = `${configPath}.${randomUUID()}.tmp`
  try {
    await fs.writeFile(tempPath, `${JSON.stringify(payload, null, 2)}\n`, {
      flag: 'wx',
      mode: 0o600
    })
    await fs.rename(tempPath, configPath)
  } finally {
    await fs.rm(tempPath, { force: true }).catch((error) => {
      if (!isMissing(error)) {
        // Ignore cleanup errors.
      }
    })
  }

  const server: BotToolServer = {
    name: DELIVERY_BROWSER_MCP_NAME,
    command: binary,
    args: ['mcp', '--tools', 'core,tabs'],
    env: {
      AGENT_BROWSER_CONFIG: configPath,
      AGENT_BROWSER_SOCKET_DIR: socketDirectory,
      NO_PROXY: '127.0.0.1,localhost,::1',
      no_proxy: '127.0.0.1,localhost,::1'
    }
  }
  return {
    server,
    instructions: buildDeliverySessionBrowserInstructions(),
    configPath,
    socketDirectory,
    cdpEndpoint
  }
}

/**
 * Cached per-session lookup shared between `resolveSessionInstructions` and `resolveSessionToolServers`
 * during a single session launch. Disabled automatically under Vitest unless explicitly tested.
 */
export function prepareDeliverySessionBrowserForSession(
  sessionId: string
): Promise<PreparedDeliverySessionBrowser | null> {
  if (process.env.VITEST) {
    return Promise.resolve(null)
  }
  const now = Date.now()
  const cached = preparedBySession.get(sessionId)
  if (cached && cached.expiresAt > now) {
    return cached.value
  }
  const value = prepareDeliverySessionBrowser({ sessionId }).catch((error: unknown) => {
    console.warn('[delivery-browser] failed to prepare daily Chrome MCP for session', error)
    return null
  })
  preparedBySession.set(sessionId, { expiresAt: now + SESSION_CACHE_TTL_MS, value })
  if (preparedBySession.size > 200) {
    for (const [key, entry] of preparedBySession.entries()) {
      if (entry.expiresAt <= now) {
        preparedBySession.delete(key)
      }
    }
  }
  return value
}
