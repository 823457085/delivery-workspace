import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, realpathSync } from 'node:fs'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { parseEnv } from 'node:util'

const DEFAULT_LEGACY_DIR = path.join(os.homedir(), 'Desktop', '工作台', 'Delivery-share-2026-09-24')
const SKIP_COPY_NAMES = new Set([
  '.state-access.json',
  '.state-backups',
  'service-lease.json',
  'backups',
  '.DS_Store',
  'workspace-build.log',
  'refactor-control',
  'refactor-workspace',
  'team-workspaces',
  'group-workspaces',
  'group-verifications',
  'chat-workspaces',
  'team-coordination-workspaces',
  'workspaces',
  'sessions',
  'turn-file-previews',
  'antigravity-attachments',
  'attachments',
  'collaboration-archive',
  'agent-browser',
  'node_modules'
])

function resolveAppRootCandidates(): string[] {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || ''
  return [
    process.cwd(),
    path.resolve(__dirname, '..', '..'),
    path.resolve(__dirname, '..', '..', '..'),
    ...(resourcesPath ? [path.join(resourcesPath, 'studio')] : [])
  ]
}

export function resolveEmbeddedBackendDir(): string | null {
  for (const root of resolveAppRootCandidates()) {
    const dir = path.join(root, 'delivery-backend')
    if (existsSync(path.join(dir, 'server', 'index.ts'))) {
      return dir
    }
  }
  return null
}

export function resolveEmbeddedDataRoot(): string {
  const userDataDir =
    process.env.ORCA_USER_DATA_PATH?.trim() ||
    process.env.ORCA_DEV_USER_DATA_PATH?.trim() ||
    path.join(os.homedir(), 'Library', 'Application Support', 'orca-delivery')
  return path.join(userDataDir, 'delivery-backend-data')
}

function locateBinary(candidates: (string | undefined)[]): string {
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  const extraDirs = ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')]
  const searchDirs = [...new Set([...pathDirs, ...extraDirs])]
  for (const name of candidates) {
    if (!name) {
      continue
    }
    const files = path.isAbsolute(name) ? [name] : searchDirs.map((dir) => path.join(dir, name))
    for (const file of files) {
      if (existsSync(file)) {
        try {
          return realpathSync(file)
        } catch {
          return file
        }
      }
    }
  }
  return ''
}

function resolveTsxLoader(backendDir: string): string {
  const roots = [path.dirname(backendDir), ...resolveAppRootCandidates()]
  for (const root of roots) {
    const pkgPath = path.join(root, 'package.json')
    if (!existsSync(pkgPath)) {
      continue
    }
    try {
      const req = createRequire(pkgPath)
      return req.resolve('tsx')
    } catch {
      // Try next root.
    }
  }
  return 'tsx'
}

export async function findFreeLocalPort(startPort = 5299, endPort = 5329): Promise<number> {
  for (let port = startPort; port <= endPort; port++) {
    const available = await new Promise<boolean>((resolve) => {
      const server = net.createServer()
      server.once('error', () => resolve(false))
      server.listen(port, '127.0.0.1', () => {
        server.close(() => resolve(true))
      })
    })
    if (available) {
      return port
    }
  }
  return startPort
}

async function copyDirFiltered(src: string, dst: string): Promise<void> {
  await fs.mkdir(dst, { recursive: true, mode: 0o700 })
  const entries = await fs.readdir(src, { withFileTypes: true })
  for (const entry of entries) {
    if (
      SKIP_COPY_NAMES.has(entry.name) ||
      entry.name.startsWith('.state-access.json') ||
      entry.name.endsWith('.lock') ||
      entry.name.endsWith('.pid') ||
      entry.name.endsWith('.sock')
    ) {
      continue
    }
    const srcPath = path.join(src, entry.name)
    const dstPath = path.join(dst, entry.name)
    if (entry.isDirectory()) {
      await copyDirFiltered(srcPath, dstPath)
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, dstPath).catch(() => {})
    }
  }
}

export async function prepareEmbeddedDataRoot(
  backendDir: string,
  dataRoot: string,
  legacyDir?: string
): Promise<void> {
  const dataDir = path.join(dataRoot, 'data')
  const sourceDir = path.join(dataRoot, 'source')
  const workspacesDir = path.join(dataRoot, 'workspaces')
  const envFile = path.join(dataRoot, '.env.local')
  const seedMarker = path.join(dataRoot, '.seeded-v1')

  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 })
  await fs.mkdir(sourceDir, { recursive: true, mode: 0o700 })
  await fs.mkdir(workspacesDir, { recursive: true, mode: 0o700 })

  const allowLegacySeed =
    process.env.ORCA_E2E_HEADLESS !== '1' || process.env.DELIVERY_SEED_LEGACY === '1'
  const candidateLegacy = legacyDir?.trim() || DEFAULT_LEGACY_DIR

  if (
    allowLegacySeed &&
    !existsSync(seedMarker) &&
    existsSync(path.join(candidateLegacy, '.local'))
  ) {
    const legacyData = path.join(candidateLegacy, '.local', 'data')
    const legacySource = path.join(candidateLegacy, '.local', 'source')
    const legacyEnv = path.join(candidateLegacy, '.env.local')
    if (existsSync(legacyData)) {
      await copyDirFiltered(legacyData, dataDir).catch(() => {})
    }
    if (existsSync(legacySource)) {
      await copyDirFiltered(legacySource, sourceDir).catch(() => {})
    }
    if (existsSync(legacyEnv) && !existsSync(envFile)) {
      await fs.copyFile(legacyEnv, envFile).catch(() => {})
    }
    await fs.writeFile(seedMarker, `${new Date().toISOString()}\n`, 'utf8').catch(() => {})
  }

  if (!existsSync(envFile)) {
    const example = path.join(backendDir, '.env.example')
    if (existsSync(example)) {
      await fs.copyFile(example, envFile).catch(() => {})
    }
  }

  const cliQueueFile = path.join(dataDir, 'cli-queue.json')
  if (!existsSync(cliQueueFile)) {
    await fs.writeFile(cliQueueFile, '{"enabled":false}\n', 'utf8').catch(() => {})
  }
}

export async function launchEmbeddedBackendProcess(options: {
  backendDir: string
  dataRoot: string
  port: number
}): Promise<ChildProcess> {
  const { backendDir, dataRoot, port } = options
  const envFile = path.join(dataRoot, '.env.local')
  const fileEnv: Record<string, string> = {}
  try {
    const parsed = parseEnv(await fs.readFile(envFile, 'utf8'))
    for (const [k, v] of Object.entries(parsed)) {
      if (v) {
        fileEnv[k] = v
      }
    }
  } catch {
    // Optional .env.local
  }

  const codexBin = locateBinary([
    fileEnv.DELIVERY_CODEX_BIN,
    process.env.DELIVERY_CODEX_BIN,
    path.join(os.homedir(), 'Applications/ChatGPT.app/Contents/Resources/codex'),
    '/Applications/ChatGPT.app/Contents/Resources/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
    process.platform === 'win32' ? 'codex.exe' : 'codex'
  ])
  const cursorBin = locateBinary([
    fileEnv.DELIVERY_CURSOR_BIN,
    process.env.DELIVERY_CURSOR_BIN,
    path.join(os.homedir(), '.local/bin/cursor-agent'),
    'cursor-agent',
    'agent'
  ])

  const tsxLoader = resolveTsxLoader(backendDir)
  const logStream = createWriteStream(path.join(dataRoot, 'embedded-backend.log'), { flags: 'a' })
  logStream.on('error', () => {
    // Prevent disk/log stream errors from crashing the Electron main process.
  })

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...fileEnv,
    ELECTRON_RUN_AS_NODE: '1',
    DELIVERY_TSX_LOADER: tsxLoader,
    PORT: String(port),
    DELIVERY_DATA_DIR: path.join(dataRoot, 'data'),
    DELIVERY_SOURCE_DATA_DIR: path.join(dataRoot, 'source'),
    DELIVERY_CREDENTIALS_FILE: envFile,
    AI_DELIVERY_KIT_ROOT: path.join(backendDir, 'bundled', 'ai-delivery-kit'),
    LOCAL_PROJECT_ROOTS: fileEnv.LOCAL_PROJECT_ROOTS || path.join(dataRoot, 'workspaces'),
    APEX_CATCHUP_JIRA_DISABLED: fileEnv.APEX_CATCHUP_JIRA_DISABLED || '1',
    APEX_CATCHUP_DATA_ROOT: path.join(dataRoot, 'catchup', 'data'),
    APEX_CATCHUP_REQUIREMENTS_ROOT: path.join(dataRoot, 'catchup', 'requirements'),
    APEX_CATCHUP_SESSIONS_ROOT: path.join(dataRoot, 'catchup', 'sessions'),
    ...(codexBin ? { DELIVERY_CODEX_BIN: codexBin } : {}),
    ...(cursorBin ? { DELIVERY_CURSOR_BIN: cursorBin } : {})
  }

  const child = spawn(
    process.execPath,
    [
      '--import',
      './server/plugins/bootstrap.mjs',
      '--import',
      tsxLoader,
      'server/index.ts',
      '--dev'
    ],
    {
      cwd: backendDir,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )

  const closeLogStream = (): void => {
    if (!logStream.writableEnded) {
      logStream.end()
    }
  }
  child.stdout?.pipe(logStream, { end: false })
  child.stderr?.pipe(logStream, { end: false })
  child.once('exit', closeLogStream)
  child.once('error', closeLogStream)
  return child
}
