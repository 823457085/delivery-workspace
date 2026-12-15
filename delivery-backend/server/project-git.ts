import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { hasConflictMarkers } from '../shared/project-code.js'
import { buildSingleHunkPatch, parseUnifiedDiffHunks } from '../shared/git-hunk-patch.js'
import { verificationArtifactDirectory } from './agent-workflow.js'
import {
  analyzeUnifiedDiff,
  buildSmartCommitMessage,
  isSensitiveCommitPath,
  scanDiffHygieneIssues,
  summarizeDiffTriage,
  type DiffHygieneWarning,
  type MergeDiffTriageSummary
} from './pr-review-intelligence.js'
import { scanWorktreeConflicts } from './worktree-conflict-radar.js'
import { analyzeRepoBlastRadius } from './repo-blast-radius.js'
import {
  draftCategorizedReleaseNotes,
  evaluateDeliveryReadinessScorecard,
  type DeliveryReadinessScorecard
} from '../shared/delivery-readiness-scorecard.js'
import type { SourceBackend } from './source-backend.js'

const exec = promisify(execFile)
const maxCodeBytes = 2 * 1024 * 1024
const fail = (message: string, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode })
const inside = (root: string, file: string) => file === root || file.startsWith(root + path.sep)
const hiddenDirectories = new Set([
  '.git',
  'node_modules',
  '.data',
  '.next',
  '.nuxt',
  '.cache',
  '.venv',
  'venv'
])
const privateName = (name: string) =>
  (/^\.env(?:\.|$)/.test(name) && !/\.(example|sample|template)$/.test(name)) ||
  /^(?:id_rsa|id_ed25519|credentials\.json)$/.test(name) ||
  /\.(?:key|pem|p12|pfx)$/.test(name)

export const redact = (value: unknown) =>
  String(value)
    .replace(/(https?:\/\/)[^\s/@]+@/g, '$1[redacted]@')
    .replace(/\b(?:gh[pousr]_[\w]+|github_pat_[\w]+|glpat-[\w-]+)\b/g, '[redacted]')

async function gitRaw(directory: string, args: string[], timeout = 30_000): Promise<string> {
  const { stdout } = await exec(
    'git',
    ['-c', 'core.hooksPath=/dev/null', '-C', directory, ...args],
    {
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_OPTIONAL_LOCKS: '0',
        GIT_TERMINAL_PROMPT: '0',
        GIT_EDITOR: 'true',
        GIT_MERGE_AUTOEDIT: 'no'
      }
    }
  )
  return stdout
}

async function runGit(
  directory: string,
  args: string[],
  timeout = 30_000,
  env?: NodeJS.ProcessEnv
): Promise<string> {
  try {
    const { stdout, stderr } = await exec('git', ['-C', directory, ...args], {
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        ...env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_EDITOR: 'true',
        GIT_MERGE_AUTOEDIT: 'no'
      }
    })
    return stdout || stderr
  } catch (error: unknown) {
    const err = error as { killed?: boolean; stderr?: string; stdout?: string }
    throw Object.assign(
      fail(
        redact(
          err.killed
            ? 'Git 操作超时，请刷新仓库状态后查看实际结果。'
            : err.stderr || err.stdout || 'Git 操作未完成。'
        ).slice(0, 5000),
        409
      ),
      {
        gitPushRejected:
          args[0] === 'push' &&
          !err.killed &&
          /Authentication failed|HTTP Basic: Access denied|requested URL returned error: (?:401|403)|Permission denied \(publickey\)|Repository not found|\[rejected\]|\[remote rejected\]/i.test(
            `${err.stderr || ''}\n${err.stdout || ''}`
          )
      }
    )
  }
}

async function runGitStdin(
  directory: string,
  args: string[],
  stdinText: string,
  timeout = 30_000
): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn('git', ['-C', directory, ...args], {
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_EDITOR: 'true',
        GIT_MERGE_AUTOEDIT: 'no'
      },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    let killedByTimeout = false
    const timer = setTimeout(() => {
      killedByTimeout = true
      child.kill('SIGKILL')
    }, timeout)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(fail(redact(err.message || 'Git 操作未完成。').slice(0, 5000), 409))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) {
        resolve(stdout || stderr)
        return
      }
      reject(
        fail(
          redact(
            killedByTimeout
              ? 'Git 操作超时，请刷新仓库状态后查看实际结果。'
              : stderr || stdout || 'Git 操作未完成。'
          ).slice(0, 5000),
          409
        )
      )
    })
    child.stdin.on('error', () => {})
    child.stdin.end(stdinText, 'utf8')
  })
}

async function resolveDirectory(value: unknown): Promise<string> {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    !path.isAbsolute(value.trim()) ||
    value.includes('\0')
  ) {
    throw fail('请选择本机文件夹的完整绝对路径。')
  }
  const real = await fs.realpath(value.trim()).catch(() => {
    throw fail('文件夹不存在或无法访问。', 404)
  })
  if (!(await fs.stat(real)).isDirectory()) throw fail('所选路径不是文件夹。')
  return real
}

function validateRelativePath(value = '', preview = true): string {
  if (
    typeof value !== 'string' ||
    value.length > 2000 ||
    path.isAbsolute(value) ||
    value.includes('\0') ||
    value
      .split(/[\\/]/)
      .some(
        (part) =>
          part === '..' ||
          part === '.git' ||
          (preview && (hiddenDirectories.has(part) || privateName(part)))
      )
  ) {
    throw fail('请选择项目内可浏览的代码文件。', 403)
  }
  return value
}

async function resolvePreviewTarget(root: string, relative: string): Promise<string> {
  const target = await fs
    .realpath(path.resolve(root, relative))
    .catch((error: { code?: string }) => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR')
        throw fail('文件或目录已不存在，请刷新后重新选择。', 404)
      throw fail('文件或目录无法读取，请检查本机访问权限。', 403)
    })
  if (!inside(root, target)) throw fail('文件或目录不在当前项目内。', 403)
  validateRelativePath(path.relative(root, target))
  return target
}

export interface ProjectGitFileItem {
  status: string
  path: string
  staged: boolean
  unstaged: boolean
  untracked: boolean
  conflict: boolean
  originalPath?: string
}

export interface ProjectGitBranchItem {
  ref: string
  name: string
  remote: boolean
  sha: string
  upstream: string
  current: boolean
  localBranch?: string
  multipleTrackingBranches?: boolean
  upstreamRemote: string
  upstreamRef: string
  worktreePaths: string[]
  switchBlockedReason: string
}

export interface ProjectGitRemoteItem {
  name: string
  url: string
  pushUrl: string
  pushUrls: string[]
  host: string
  provider: string
  webUrl: string
}

export interface ProjectGitCommitItem {
  sha: string
  subject: string
  author: string
  date: string
}

export interface ProjectGitCommitFileStat {
  path: string
  status: string
  additions: number | null
  deletions: number | null
  binary: boolean
}

export interface ProjectGitCommitDetail {
  sha: string
  parents: string[]
  author: string
  email: string
  date: string
  subject: string
  body: string
  files: ProjectGitCommitFileStat[]
  filesTruncated: boolean
  patch: string
  patchTruncated: boolean
}

export interface ProjectGitStashItem {
  ref: string
  index: number
  sha: string
  branch: string
  subject: string
  date: string
}

export interface ProjectGitMergePreview {
  sourceRef: string
  sourceName: string
  sourceSha: string
  targetRef: string
  targetName: string
  targetSha: string
  mergeBase: string
  ahead: number
  behind: number
  alreadyMerged: boolean
  canFastForward: boolean
  commits: ProjectGitCommitItem[]
  commitsTruncated: boolean
  files: { path: string; additions: number | null; deletions: number | null; binary: boolean }[]
  filesTruncated: boolean
  totals: { files: number; additions: number; deletions: number; binaryFiles: number }
  branchDiff: { files: { path: string; status: string }[]; total: number }
  triage?: MergeDiffTriageSummary
  scorecard?: DeliveryReadinessScorecard
  releaseNotesMarkdown?: string
}

export interface ProjectGitCommitAssist {
  scope: 'staged' | 'unstaged' | 'clean'
  fileCount: number
  suggestedSubject: string
  suggestedBody: string
  suggestedMessage: string
  hygieneWarnings: DiffHygieneWarning[]
  triage?: MergeDiffTriageSummary
}

export interface ProjectGitSnapshot {
  available: boolean
  isGit: boolean
  directory: string
  branch: string
  head: string
  upstream: string
  ahead: number | null
  behind: number | null
  checkedAt: string
  counts: {
    total: number
    staged: number
    unstaged: number
    untracked: number
    conflicts: number
  }
  clean: boolean
  files: ProjectGitFileItem[]
  truncated: boolean
  branches: ProjectGitBranchItem[]
  remotes: ProjectGitRemoteItem[]
  mergeInProgress: boolean
  sequencerState?: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null
  stashes: ProjectGitStashItem[]
  log: ProjectGitCommitItem[]
  revision: string
}

function remoteInfo(
  name: string,
  url: string,
  pushUrl: string
): Omit<ProjectGitRemoteItem, 'pushUrls'> {
  let host = ''
  let pathname = ''
  try {
    const parsed = new URL(url)
    host = parsed.hostname
    pathname = parsed.pathname
  } catch {
    const match = url.match(/^[^@]+@([^:]+):(.+)$/)
    if (match) {
      host = match[1]
      pathname = '/' + match[2]
    }
  }
  return {
    name,
    url: redact(url),
    pushUrl: redact(pushUrl),
    host,
    provider:
      host === 'codeup.aliyun.com'
        ? 'Codeup'
        : host === 'github.com'
          ? 'GitHub'
          : /gitlab/i.test(host)
            ? 'GitLab'
            : 'Git',
    webUrl: host ? `https://${host}${pathname.replace(/\.git$/, '')}` : ''
  }
}

export function validateRemoteUrl(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 2000 ||
    /[\s\x00-\x1f]/.test(value) ||
    value.startsWith('-')
  ) {
    throw fail('请输入有效的 SSH 或 HTTPS 仓库地址。')
  }
  const trimmed = value.trim()
  if (path.isAbsolute(trimmed)) return trimmed
  if (/^[\w.-]+@[\w.-]+:[\w./-]+$/.test(trimmed)) return trimmed
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw fail('请输入有效的 SSH 或 HTTPS 仓库地址。')
  }
  if (
    !['https:', 'ssh:'].includes(url.protocol) ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol === 'https:' && url.username)
  ) {
    throw fail('仓库地址不能包含密码或 Token，请使用本机 Git 凭据。')
  }
  return trimmed
}

async function validateBranchName(directory: string, value: unknown): Promise<string> {
  const invalidName =
    '分支名称格式不正确。可参考「feature/APEX-655-fix」，请避开空格、连续斜杠和保留名称 HEAD。'
  if (typeof value !== 'string' || value.length > 200) throw fail(invalidName)
  const branch = value.trim()
  if (!branch || branch === 'HEAD' || branch.startsWith('-') || /[\x00-\x20]/.test(branch))
    throw fail(invalidName)
  try {
    await gitRaw(directory, ['check-ref-format', `refs/heads/${branch}`])
  } catch (error) {
    if ((error as { code?: string | number }).code === 1) throw fail(invalidName)
    throw fail('暂时无法校验分支名称，请刷新仓库状态后重试。', 409)
  }
  return branch
}

async function ensureNewLocalBranchName(
  directory: string,
  branch: string,
  branches: ProjectGitBranchItem[]
) {
  const localBranches = branches.filter((item) => !item.remote)
  const findConflict = (ignoreCase: boolean) => {
    const candidate = ignoreCase ? branch.toLowerCase() : branch
    const conflict = localBranches.find(({ name }) => {
      const existing = ignoreCase ? name.toLowerCase() : name
      return (
        existing === candidate ||
        candidate.startsWith(`${existing}/`) ||
        existing.startsWith(`${candidate}/`)
      )
    })
    if (conflict) {
      if (conflict.name === branch) return `本地分支「${branch}」已存在，请更换分支名。`
      if (conflict.name.toLowerCase() === candidate) {
        return `本地分支「${conflict.name}」已存在，与你输入的名称仅大小写不同。要从所选起点新建，请更换分支名。`
      }
      return `分支名「${branch}」与本地分支「${conflict.name}」存在路径冲突。Git 分支名不能同时作为其他分支的目录，请更换分支名。`
    }
    if (!ignoreCase) return

    // 复用已有目录的拼写，避免 HEAD 中的分支名与磁盘上的引用名称不一致。
    const parts = branch.split('/')
    for (const { name } of localBranches) {
      const existing = name.split('/')
      for (let i = 0; i < Math.min(parts.length, existing.length) - 1; i++) {
        if (parts[i].toLowerCase() !== existing[i].toLowerCase()) break
        if (parts[i] !== existing[i])
          return `分支目录仅大小写不同，请沿用已有目录的拼写「${existing.slice(0, i + 1).join('/')}」。`
      }
    }
  }
  const exact = findConflict(false)
  if (exact) throw fail(exact, 409)
  const caseConflict = findConflict(true)
  if (
    caseConflict &&
    (
      await gitRaw(directory, ['config', '--bool', '--get', 'core.ignoreCase']).catch(() => '')
    ).trim() === 'true'
  ) {
    throw fail(caseConflict, 409)
  }
}

function parseStatusEntries(statusOut: string) {
  const entries = statusOut.split('\0')
  const files: ProjectGitFileItem[] = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry) continue
    const code = entry.slice(0, 2)
    const conflict = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].includes(code)
    const item: ProjectGitFileItem = {
      status: code.trim(),
      path: entry.slice(3),
      staged: !conflict && code[0] !== ' ' && code[0] !== '?',
      unstaged: !conflict && code[1] !== ' ' && code[1] !== '?',
      untracked: code === '??',
      conflict
    }
    if (/[RC]/.test(code)) {
      item.originalPath = entries[i + 1]
      i++
    }
    files.push(item)
  }
  return files
}

async function normalizeWorktreesForRemovalRevision(
  worktreesOut: string,
  directory: string
): Promise<string> {
  const blocks: string[][] = []
  let current: string[] = []
  for (const field of worktreesOut.split('\0')) {
    if (!field) {
      if (current.length) {
        blocks.push(current)
        current = []
      }
      continue
    }
    current.push(field)
  }
  if (current.length) blocks.push(current)
  const normalized = await Promise.all(
    blocks.map(async (block) => {
      const mapped = await Promise.all(
        block.map(async (field) => {
          if (!field.startsWith('worktree ')) return field
          const rawPath = field.slice(9)
          if (rawPath === directory) return 'worktree'
          const canonical = await fs.realpath(rawPath).catch(() => rawPath)
          return canonical === directory ? 'worktree' : `worktree ${canonical}`
        })
      )
      return mapped.join('\0')
    })
  )
  return normalized.sort().join('\0\0')
}

export async function readProjectGitSnapshot(
  rawDirectory: string,
  options: { forRemoval?: boolean; forDelivery?: boolean } = {}
): Promise<ProjectGitSnapshot> {
  let directory = await resolveDirectory(rawDirectory)
  let isGit = false
  try {
    const root = await gitRaw(directory, ['rev-parse', '--show-toplevel'])
    directory = await fs.realpath(root.replace(/\r?\n$/, ''))
    isGit = true
  } catch {
    isGit = false
  }
  if (!isGit) {
    return {
      available: true,
      isGit: false,
      directory,
      branch: '',
      head: '',
      upstream: '',
      ahead: null,
      behind: null,
      checkedAt: new Date().toISOString(),
      counts: { total: 0, staged: 0, unstaged: 0, untracked: 0, conflicts: 0 },
      clean: true,
      files: [],
      truncated: false,
      branches: [],
      remotes: [],
      mergeInProgress: false,
      sequencerState: null as 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null,
      stashes: [],
      log: [],
      revision: ''
    }
  }

  const [
    statusOut,
    branchOut,
    headOut,
    upstreamOut,
    divergenceOut,
    refsOut,
    namesOut,
    historyOut,
    mergeOut,
    indexOut,
    worktreesOut,
    stashOut,
    gitDirOut
  ] = await Promise.all([
    gitRaw(directory, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
      ...(options.forDelivery
        ? ['--', `:(top,exclude,literal)${verificationArtifactDirectory}`]
        : [])
    ]),
    gitRaw(directory, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => ''),
    gitRaw(directory, ['rev-parse', '--verify', 'HEAD']).catch(() => ''),
    gitRaw(directory, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']).catch(
      () => ''
    ),
    gitRaw(directory, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}']).catch(
      () => ''
    ),
    gitRaw(directory, [
      'for-each-ref',
      '--format=%(refname)%00%(objectname)%00%(upstream:short)%00%(HEAD)%00%(upstream:remotename)%00%(upstream:remoteref)',
      'refs/heads',
      'refs/remotes'
    ]),
    gitRaw(directory, ['remote']),
    gitRaw(directory, ['log', '-30', '--format=%H%x00%s%x00%an%x00%aI']).catch(() => ''),
    gitRaw(directory, ['rev-parse', '--verify', 'MERGE_HEAD']).catch(() => ''),
    gitRaw(directory, ['ls-files', '--stage', '-z']),
    gitRaw(directory, ['worktree', 'list', '--porcelain', '-z']),
    gitRaw(directory, ['log', '-g', '-30', '--format=%gd%x00%H%x00%gs%x00%aI', 'refs/stash']).catch(
      () => ''
    ),
    gitRaw(directory, ['rev-parse', '--path-format=absolute', '--git-dir']).catch(() => '')
  ])

  const gitDir = gitDirOut.trim()
  const existsInGitDir = async (sub: string) =>
    gitDir
      ? fs.access(path.join(gitDir, sub)).then(
          () => true,
          () => false
        )
      : false
  let sequencerState: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null = mergeOut.trim()
    ? 'merge'
    : null
  if (!sequencerState && gitDir) {
    const [rebaseMerge, rebaseApply, cherryPickHead, revertHead] = await Promise.all([
      existsInGitDir('rebase-merge'),
      existsInGitDir('rebase-apply'),
      existsInGitDir('CHERRY_PICK_HEAD'),
      existsInGitDir('REVERT_HEAD')
    ])
    if (rebaseMerge || rebaseApply) sequencerState = 'rebase'
    else if (cherryPickHead) sequencerState = 'cherry-pick'
    else if (revertHead) sequencerState = 'revert'
  }

  const files = parseStatusEntries(statusOut)

  const [ahead, behind] = divergenceOut.trim().split(/\s+/).map(Number)
  const upstream = upstreamOut.trim()
  const branches: ProjectGitBranchItem[] = refsOut
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [ref, sha, branchUpstream, current, upstreamRemote, upstreamRef] = line.split('\0')
      return {
        ref,
        name: ref.replace(/^refs\/(heads|remotes)\//, ''),
        remote: ref.startsWith('refs/remotes/'),
        sha,
        upstream: branchUpstream,
        current: current === '*',
        upstreamRemote,
        upstreamRef,
        worktreePaths: [],
        switchBlockedReason: ''
      }
    })
    .filter((b) => !b.remote || !b.name.endsWith('/HEAD'))

  // NUL-delimited porcelain preserves spaces, Unicode and newlines in worktree paths.
  const worktrees = new Map<string, string[]>()
  let worktreePath = ''
  for (const field of worktreesOut.split('\0')) {
    if (!field) worktreePath = ''
    else if (field.startsWith('worktree ')) worktreePath = field.slice(9)
    else if (field.startsWith('branch ') && worktreePath) {
      const ref = field.slice(7)
      const canonical = await fs.realpath(worktreePath).catch(() => worktreePath)
      worktrees.set(ref, [...(worktrees.get(ref) || []), canonical])
    }
  }
  for (const branch of branches.filter((b) => !b.remote)) {
    branch.worktreePaths = worktrees.get(branch.ref) || []
    const occupied = branch.worktreePaths.filter((location) => location !== directory)
    if (occupied.length)
      branch.switchBlockedReason = `该分支已在其他工作区检出，请在对应工作区操作：${occupied.join('、')}`
  }

  for (const branch of branches.filter((b) => b.remote)) {
    const tracked = branches.filter((b) => !b.remote && b.upstream === branch.name)
    const local =
      tracked.find((b) => b.current) ||
      tracked.find((b) => b.name === branch.name.slice(branch.name.indexOf('/') + 1)) ||
      (tracked.length === 1 ? tracked[0] : null)
    branch.localBranch = local?.name || ''
    branch.multipleTrackingBranches = !local && tracked.length > 1
    branch.worktreePaths = local?.worktreePaths || []
    branch.switchBlockedReason =
      local?.switchBlockedReason ||
      (branch.multipleTrackingBranches
        ? '有多个本地分支跟踪此远程分支，请从本地分支列表选择。'
        : !local &&
            branches.some(
              (b) => !b.remote && b.name === branch.name.slice(branch.name.indexOf('/') + 1)
            )
          ? '同名本地分支未跟踪此远程分支，请从本地分支列表选择。'
          : '')
  }

  const remotes: ProjectGitRemoteItem[] = await Promise.all(
    namesOut
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(async (name) => {
        const pushUrls = (await runGit(directory, ['remote', 'get-url', '--push', '--all', name]))
          .trim()
          .split('\n')
        const fetchUrl = (await runGit(directory, ['remote', 'get-url', name])).trim()
        return {
          ...remoteInfo(name, fetchUrl, pushUrls[0] || fetchUrl),
          pushUrls: pushUrls.map(redact)
        }
      })
  )

  const head = headOut.trim()
  const conflictFiles = files.filter((file) => file.conflict)
  const cappedFiles = [...conflictFiles, ...files.filter((file) => !file.conflict)].slice(0, 200)
  const revisionFiles = options.forRemoval ? files : cappedFiles
  const workingFiles = await Promise.all(
    revisionFiles.map(async (file) => {
      const stat = await fs
        .lstat(path.join(directory, file.path), { bigint: true })
        .catch(() => undefined)
      return stat
        ? `${file.path}\0${stat.size}\0${stat.mtimeNs}\0${stat.ctimeNs}\0${stat.ino}`
        : `${file.path}\0missing`
    })
  )
  // 删除会先隔离目录，复核时忽略本工作区路径及因重命名到 .delivery-delete-* 引起的列表重排。
  const revisionWorktrees = options.forRemoval
    ? await normalizeWorktreesForRemovalRevision(worktreesOut, directory)
    : worktreesOut
  const revision = createHash('sha256')
    .update(
      `${head}\0${indexOut}\0${statusOut}\0${workingFiles.join('\0')}\0${refsOut}\0${revisionWorktrees}\0${mergeOut}\0${JSON.stringify(remotes)}`
    )
    .digest('hex')

  return {
    available: true,
    isGit: true,
    directory,
    branch: branchOut.trim(),
    head,
    upstream,
    ahead: upstream && Number.isFinite(ahead) ? ahead : null,
    behind: upstream && Number.isFinite(behind) ? behind : null,
    checkedAt: new Date().toISOString(),
    counts: {
      total: files.length,
      staged: files.filter((f) => f.staged).length,
      unstaged: files.filter((f) => f.unstaged).length,
      untracked: files.filter((f) => f.untracked).length,
      conflicts: conflictFiles.length
    },
    clean: files.length === 0,
    files: cappedFiles,
    truncated: files.length > 200,
    branches,
    remotes,
    mergeInProgress: Boolean(mergeOut.trim()),
    sequencerState,
    stashes: stashOut
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line, idx) => {
        const [ref = `stash@{${idx}}`, sha = '', rawSubject = '', date = ''] = line.split('\0')
        const idxMatch = /^stash@\{(\d+)\}$/.exec(ref)
        const branchMatch = /^(?:WIP on|On) ([^:]+):\s*(.*)$/.exec(rawSubject)
        return {
          ref,
          index: idxMatch ? Number.parseInt(idxMatch[1]!, 10) : idx,
          sha,
          branch: branchMatch ? branchMatch[1]!.trim() : '',
          subject: (branchMatch ? branchMatch[2] : rawSubject)?.trim() || rawSubject,
          date
        }
      }),
    log: historyOut
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [sha, subject, author, date] = line.split('\0')
        return { sha, subject, author, date }
      }),
    revision
  }
}

export async function readProjectTree(rawDirectory: string, relative = '') {
  validateRelativePath(relative)
  const root = await resolveDirectory(rawDirectory)
  const target = await resolvePreviewTarget(root, relative)
  if (!(await fs.stat(target)).isDirectory()) throw fail('所选路径不是文件夹。')
  const entries = (await fs.readdir(target, { withFileTypes: true })).filter(
    (entry) => !hiddenDirectories.has(entry.name) && !privateName(entry.name)
  )
  entries.sort(
    (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name)
  )
  return {
    path: relative,
    parent: relative ? (path.dirname(relative) === '.' ? '' : path.dirname(relative)) : '',
    entries: entries.slice(0, 1000).map((entry) => ({
      name: entry.name,
      path: path.join(relative, entry.name),
      directory: entry.isDirectory(),
      symlink: entry.isSymbolicLink()
    })),
    truncated: entries.length > 1000
  }
}

export async function readProjectCode(rawDirectory: string, relative: string) {
  validateRelativePath(relative)
  const root = await resolveDirectory(rawDirectory)
  const filename = await resolvePreviewTarget(root, relative)
  const stat = await fs.stat(filename, { bigint: true })
  if (!stat.isFile() || stat.size > BigInt(maxCodeBytes)) {
    throw fail('仅支持预览 2 MiB 以内的文本文件。')
  }
  const bytes = await fs.readFile(filename)
  if (bytes.includes(0)) throw fail('该文件不是可预览的文本文件。')
  const content = bytes.toString('utf8')
  if (!Buffer.from(content, 'utf8').equals(bytes)) throw fail('仅支持 UTF-8 文本文件。')
  const [context, unmerged] = await Promise.all([
    gitRaw(root, ['rev-parse', 'HEAD', '--symbolic-full-name', 'HEAD']).catch(() => ''),
    gitRaw(root, ['--literal-pathspecs', 'ls-files', '-u', '-z', '--', relative]).catch(() => '')
  ])
  const revision = createHash('sha256')
    .update(
      `${filename}\0${stat.ino}\0${stat.mode}\0${stat.mtimeNs}\0${stat.ctimeNs}\0${context}\0${unmerged}\0`
    )
    .update(bytes)
    .digest('hex')
  return {
    path: relative,
    content,
    size: bytes.length,
    revision,
    conflict: !!unmerged,
    editable: filename === path.resolve(root, relative)
  }
}

export async function readProjectDiff(rawDirectory: string, file: string, staged: boolean) {
  validateRelativePath(file, false)
  // 查看单个文件差异只需一次状态查询，不再读取分支、远端、日志等完整快照。
  const selected = await resolveDirectory(rawDirectory)
  const root = await gitRaw(selected, ['rev-parse', '--show-toplevel']).catch(() => {
    throw fail('当前目录不是可用的 Git 仓库。')
  })
  const directory = await fs.realpath(root.replace(/\r?\n$/, ''))
  const item = parseStatusEntries(
    await gitRaw(directory, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
  ).find((f) => f.path === file)
  if (!item) throw fail('当前文件没有待提交改动。')
  if (item.untracked) {
    const code = await readProjectCode(directory, file)
    return {
      patch: code.content
        .split('\n')
        .map((line) => `+${line}`)
        .join('\n'),
      truncated: false
    }
  }
  const patch = await runGit(directory, [
    '--literal-pathspecs',
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    ...(staged ? ['--cached'] : []),
    '--',
    file,
    ...(item.originalPath ? [item.originalPath] : [])
  ])
  return { patch: patch.slice(0, 512 * 1024), truncated: patch.length > 512 * 1024 }
}

export async function readProjectStashDiff(rawDirectory: string, stashRef: string) {
  const cleanRef = typeof stashRef === 'string' ? stashRef.trim() : ''
  if (!/^stash@\{\d{1,3}\}$/.test(cleanRef)) {
    throw fail('请选择有效的 Git 贮藏条目。')
  }
  const selected = await resolveDirectory(rawDirectory)
  const root = await gitRaw(selected, ['rev-parse', '--show-toplevel']).catch(() => {
    throw fail('当前目录不是可用的 Git 仓库。')
  })
  const directory = await fs.realpath(root.replace(/\r?\n$/, ''))
  const sha = (
    await gitRaw(directory, ['rev-parse', '--verify', `${cleanRef}^{commit}`]).catch(() => '')
  ).trim()
  if (!sha) {
    throw fail('所选贮藏条目不存在或已被移除，请刷新后重试。', 404)
  }
  const patch = await gitRaw(directory, [
    'stash',
    'show',
    '--include-untracked',
    '-p',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    cleanRef
  ]).catch(() =>
    runGit(directory, [
      'stash',
      'show',
      '-p',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      cleanRef
    ])
  )
  return {
    ref: cleanRef,
    sha,
    patch: patch.slice(0, 512 * 1024),
    truncated: patch.length > 512 * 1024
  }
}

export async function readProjectCommitDetail(
  rawDirectory: string,
  rawSha: string
): Promise<ProjectGitCommitDetail> {
  const cleanSha = typeof rawSha === 'string' ? rawSha.trim() : ''
  if (!/^[0-9a-f]{7,40}$/i.test(cleanSha)) {
    throw fail('请选择有效的提交哈希（SHA）。')
  }
  const selected = await resolveDirectory(rawDirectory)
  const root = await gitRaw(selected, ['rev-parse', '--show-toplevel']).catch(() => {
    throw fail('当前目录不是可用的 Git 仓库。')
  })
  const directory = await fs.realpath(root.replace(/\r?\n$/, ''))
  const sha = (
    await gitRaw(directory, ['rev-parse', '--verify', `${cleanSha}^{commit}`]).catch(() => '')
  ).trim()
  if (!sha) {
    throw fail('所选提交不存在或不在当前仓库中。', 404)
  }

  const [metaRaw, numstatOut, statusOut, patchOut] = await Promise.all([
    gitRaw(directory, ['show', '-s', '--format=%H%x00%P%x00%an%x00%ae%x00%aI%x00%s%x00%b', sha]),
    gitRaw(directory, [
      'diff-tree',
      '--root',
      '--no-commit-id',
      '--no-renames',
      '--numstat',
      '-z',
      sha
    ]),
    gitRaw(directory, [
      'diff-tree',
      '--root',
      '--no-commit-id',
      '--no-renames',
      '--name-status',
      '-z',
      sha
    ]),
    gitRaw(directory, [
      'show',
      '--root',
      '--format=',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--find-renames',
      '--unified=3',
      sha
    ])
  ])

  const [
    fullSha = sha,
    parentsRaw = '',
    author = '',
    email = '',
    date = '',
    subject = '',
    bodyRaw = ''
  ] = metaRaw.split('\0')
  const parents = parentsRaw.trim() ? parentsRaw.trim().split(/\s+/) : []

  const statusMap = new Map<string, string>()
  const statusTokens = statusOut.split('\0')
  for (let i = 0; i + 1 < statusTokens.length; i += 2) {
    const st = statusTokens[i]!.trim()
    const fp = statusTokens[i + 1]!
    if (fp) statusMap.set(fp, st || 'M')
  }

  const allFiles: ProjectGitCommitFileStat[] = numstatOut
    .split('\0')
    .filter(Boolean)
    .map((record) => {
      const firstTab = record.indexOf('\t')
      const secondTab = record.indexOf('\t', firstTab + 1)
      const addStr = record.slice(0, firstTab)
      const delStr = record.slice(firstTab + 1, secondTab)
      const filePath = record.slice(secondTab + 1)
      return {
        path: filePath,
        status: statusMap.get(filePath) || 'M',
        additions: addStr === '-' ? null : Number(addStr),
        deletions: delStr === '-' ? null : Number(delStr),
        binary: addStr === '-' || delStr === '-'
      }
    })

  const maxPatch = 512 * 1024
  return {
    sha: fullSha.trim() || sha,
    parents,
    author,
    email,
    date,
    subject,
    body: bodyRaw.trim(),
    files: allFiles.slice(0, 120),
    filesTruncated: allFiles.length > 120,
    patch: patchOut.slice(0, maxPatch),
    patchTruncated: patchOut.length > maxPatch
  }
}

const repoLocks = new Set<string>()
const indexOnlyActions = new Set([
  'stage',
  'unstage',
  'stage-all',
  'unstage-all',
  'stage-hunk',
  'unstage-hunk',
  'resolve-conflict',
  'stash-drop',
  'test-remote'
])

/** 工作区清理与编辑、分支、提交等操作共用同一仓库锁。 */
export async function withProjectGitLock<T>(
  directory: string,
  action: () => Promise<T>
): Promise<T> {
  const common = (
    await gitRaw(directory, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  ).trim()
  if (repoLocks.has(common)) throw fail('该仓库有 Git 操作正在执行，请稍后再试。', 409)
  repoLocks.add(common)
  try {
    return await action()
  } finally {
    repoLocks.delete(common)
  }
}

export async function saveProjectCode(input: Record<string, unknown>) {
  if (
    typeof input.file !== 'string' ||
    typeof input.content !== 'string' ||
    typeof input.revision !== 'string' ||
    !input.revision
  ) {
    throw fail('请先读取文件后再保存。')
  }
  validateRelativePath(input.file)
  const content = input.content
  if (Buffer.byteLength(content, 'utf8') > maxCodeBytes || content.includes('\0'))
    throw fail('仅支持保存 2 MiB 以内的 UTF-8 文本文件。')
  const directory = await resolveDirectory(input.path)
  const common = (
    await gitRaw(directory, ['rev-parse', '--path-format=absolute', '--git-common-dir']).catch(
      () => {
        throw fail('当前目录不是可用的 Git 仓库。')
      }
    )
  ).trim()
  if (repoLocks.has(common)) throw fail('该仓库有 Git 操作正在执行，请稍后再试。', 409)
  repoLocks.add(common)
  try {
    const current = await readProjectCode(directory, input.file)
    if (!current.editable) throw fail('符号链接文件仅支持预览，请打开原文件编辑。', 403)
    if (current.revision !== input.revision)
      throw fail('文件或分支已变化，未覆盖磁盘内容。请保留编辑内容并重新打开文件。', 409)
    if (input.resolve === true) {
      if (!current.conflict) throw fail('该文件已不处于冲突状态，请重新打开文件。', 409)
      if (hasConflictMarkers(content)) throw fail('仍有冲突标记，请处理完成后再标记已解决。', 409)
    }
    const filename = await resolvePreviewTarget(directory, input.file)
    const handle = await fs.open(filename, constants.O_RDWR | constants.O_NOFOLLOW)
    try {
      const stat = await handle.stat({ bigint: true })
      const latest = await fs.stat(filename, { bigint: true })
      if (
        stat.ino !== latest.ino ||
        (await readProjectCode(directory, input.file)).revision !== input.revision
      ) {
        throw fail('文件或分支已变化，未覆盖磁盘内容。请保留编辑内容并重新打开文件。', 409)
      }
      const bytes = Buffer.from(content, 'utf8')
      await handle.writeFile(bytes)
      await handle.truncate(bytes.length)
    } finally {
      await handle.close()
    }
    let resolutionError: string | undefined
    if (input.resolve === true) {
      try {
        await runGit(directory, ['--literal-pathspecs', 'add', '--', input.file])
      } catch (error) {
        resolutionError = `文件已保存，但标记已解决失败：${(error as Error).message}`
      }
    }
    return {
      ok: true,
      code: await readProjectCode(directory, input.file),
      ...(resolutionError ? { resolutionError } : {})
    }
  } finally {
    repoLocks.delete(common)
  }
}

export async function executeProjectGitAction(
  input: Record<string, unknown>,
  sourceBackend: SourceBackend
) {
  const delivery = { remoteStarted: false }
  try {
    return await executeProjectGitActionInner(input, sourceBackend, delivery)
  } catch (error) {
    if (input.action === 'deliver')
      throw Object.assign(error instanceof Error ? error : new Error('Git 交付未完成。'), {
        definite: !delivery.remoteStarted,
        uncertain: delivery.remoteStarted
      })
    throw error
  }
}

// Compare immutable commits without switching branches or touching the index.
async function readMergePreview(
  current: ProjectGitSnapshot,
  source: ProjectGitBranchItem
): Promise<ProjectGitMergePreview> {
  const directory = current.directory
  const sourceSha = source.sha,
    targetSha = current.head
  const mergeBase = (
    await gitRaw(directory, ['merge-base', targetSha, sourceSha]).catch(() => '')
  ).trim()
  if (!mergeBase) throw fail('来源分支与当前分支没有共同祖先，无法预览合并。', 409)
  const [countsOut, commitsOut, filesOut, branchDiffOut] = await Promise.all([
    gitRaw(directory, ['rev-list', '--left-right', '--count', `${targetSha}...${sourceSha}`]),
    gitRaw(directory, [
      'log',
      '-100',
      '--format=%H%x00%s%x00%an%x00%aI',
      `${targetSha}..${sourceSha}`
    ]),
    gitRaw(directory, [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--numstat',
      '-z',
      mergeBase,
      sourceSha,
      '--'
    ]),
    gitRaw(directory, [
      'diff',
      '--no-ext-diff',
      '--no-renames',
      '--name-status',
      '-z',
      targetSha,
      sourceSha,
      '--'
    ])
  ])
  const [behind, ahead] = countsOut.trim().split(/\s+/).map(Number)
  const files = filesOut
    .split('\0')
    .filter(Boolean)
    .map((record) => {
      const firstTab = record.indexOf('\t'),
        secondTab = record.indexOf('\t', firstTab + 1)
      const additions = record.slice(0, firstTab),
        deletions = record.slice(firstTab + 1, secondTab)
      return {
        path: record.slice(secondTab + 1),
        additions: additions === '-' ? null : Number(additions),
        deletions: deletions === '-' ? null : Number(deletions),
        binary: additions === '-' || deletions === '-'
      }
    })
  const branchEntries = branchDiffOut.split('\0')
  const branchFiles = []
  for (let i = 0; i + 1 < branchEntries.length; i += 2) {
    branchFiles.push({ status: branchEntries[i], path: branchEntries[i + 1] })
  }
  const patchOut =
    ahead > 0 && files.length > 0
      ? await gitRaw(
          directory,
          [
            'diff',
            '--no-ext-diff',
            '--no-textconv',
            '--find-renames',
            '--unified=2',
            mergeBase,
            sourceSha,
            '--',
            '.',
            ':(exclude).delivery-artifacts'
          ],
          15_000
        ).catch(() => '')
      : ''
  const triage = patchOut ? summarizeDiffTriage(analyzeUnifiedDiff(patchOut)) : undefined
  const commitItems = commitsOut
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((record) => {
      const [sha, subject, author, date] = record.split('\0')
      return { sha, subject, author, date }
    })
  const totals = {
    files: files.length,
    additions: files.reduce((sum, file) => sum + (file.additions || 0), 0),
    deletions: files.reduce((sum, file) => sum + (file.deletions || 0), 0),
    binaryFiles: files.filter((file) => file.binary).length
  }
  let scorecard: DeliveryReadinessScorecard | undefined
  let releaseNotesMarkdown: string | undefined
  if (ahead > 0) {
    const hygieneWarnings = patchOut ? scanDiffHygieneIssues(patchOut) : []
    const blastRadius = patchOut
      ? await analyzeRepoBlastRadius(directory, patchOut).catch(() => undefined)
      : undefined
    scorecard = evaluateDeliveryReadinessScorecard({
      totals,
      sourceFiles: triage?.sourceFiles,
      testFiles: triage?.testFiles,
      generatedFiles: triage?.generatedFiles,
      missingTestsWarning: triage?.missingTestsWarning,
      largeDiffTriggered: triage?.largeDiffTriggered,
      behindTargetCommits: behind,
      canFastForward: ahead > 0 && behind === 0,
      triageRisks: triage?.risks,
      hygieneWarnings,
      blastRadius
    })
    releaseNotesMarkdown = draftCategorizedReleaseNotes({
      sourceBranch: source.name,
      targetBranch: current.branch,
      commits: commitItems,
      files: branchFiles,
      triageRisks: triage?.risks,
      breakingExports: blastRadius?.touchedExports
    }).markdown
  }
  return {
    sourceRef: source.ref,
    sourceName: source.name,
    sourceSha,
    targetRef: `refs/heads/${current.branch}`,
    targetName: current.branch,
    targetSha,
    mergeBase,
    ahead,
    behind,
    alreadyMerged: ahead === 0,
    canFastForward: ahead > 0 && behind === 0,
    commits: commitItems,
    commitsTruncated: ahead > 100,
    files: files.slice(0, 100),
    filesTruncated: files.length > 100,
    branchDiff: { files: branchFiles.slice(0, 100), total: branchFiles.length },
    ...(triage ? { triage } : {}),
    ...(scorecard ? { scorecard } : {}),
    ...(releaseNotesMarkdown ? { releaseNotesMarkdown } : {}),
    totals
  }
}

export async function synthesizeUntrackedFilesPatch(
  directory: string,
  relativePaths: string[],
  maxFiles = 12
): Promise<string> {
  const blocks: string[] = []
  for (const relPath of relativePaths.slice(0, maxFiles)) {
    const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (
      !normalized ||
      normalized.includes('\0') ||
      isSensitiveCommitPath(normalized) ||
      normalized
        .split('/')
        .some((seg) => seg === '..' || seg === '.git' || hiddenDirectories.has(seg))
    ) {
      continue
    }
    const target = path.resolve(directory, normalized)
    if (!inside(directory, target)) continue
    const stat = await fs.lstat(target).catch(() => null)
    if (!stat || stat.isSymbolicLink() || !stat.isFile() || stat.size <= 0 || stat.size > 64 * 1024)
      continue
    const realTarget = await fs.realpath(target).catch(() => '')
    if (!realTarget || !inside(directory, realTarget)) continue
    const buf = await fs.readFile(realTarget).catch(() => null)
    if (!buf || buf.subarray(0, 4096).includes(0)) continue
    const lines = buf.toString('utf8').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
    blocks.push(
      [
        `diff --git a/${normalized} b/${normalized}`,
        'new file mode 100644',
        '--- /dev/null',
        `+++ b/${normalized}`,
        `@@ -0,0 +1,${lines.length} @@`,
        ...lines.map((line) => `+${line}`)
      ].join('\n')
    )
  }
  return blocks.join('\n')
}

async function readCommitAssist(current: ProjectGitSnapshot): Promise<ProjectGitCommitAssist> {
  const directory = current.directory
  const isUserFile = (filePath: string) =>
    filePath !== verificationArtifactDirectory &&
    !filePath.startsWith(`${verificationArtifactDirectory}/`)
  const staged = current.files.filter(
    (file) => !file.conflict && file.staged && isUserFile(file.path)
  )
  const unstaged = current.files.filter(
    (file) => !file.conflict && (file.unstaged || file.untracked) && isUserFile(file.path)
  )

  if (!staged.length && !unstaged.length) {
    const suggestion = buildSmartCommitMessage({ files: [], branch: current.branch })
    return {
      scope: 'clean',
      fileCount: 0,
      suggestedSubject: suggestion.subject,
      suggestedBody: suggestion.body,
      suggestedMessage: suggestion.fullMessage,
      hygieneWarnings: []
    }
  }

  const scope = staged.length > 0 ? 'staged' : 'unstaged'
  const targetFiles = scope === 'staged' ? staged : unstaged
  let patch = ''
  if (scope === 'staged') {
    patch = await gitRaw(
      directory,
      [
        'diff',
        '--cached',
        '--no-ext-diff',
        '--no-textconv',
        '--find-renames',
        '--unified=2',
        '--',
        '.',
        `:(exclude)${verificationArtifactDirectory}`
      ],
      15_000
    ).catch(() => '')
  } else {
    const [trackedPatch, untrackedPatch] = await Promise.all([
      gitRaw(
        directory,
        [
          'diff',
          '--no-ext-diff',
          '--no-textconv',
          '--find-renames',
          '--unified=2',
          '--',
          '.',
          `:(exclude)${verificationArtifactDirectory}`
        ],
        15_000
      ).catch(() => ''),
      synthesizeUntrackedFilesPatch(
        directory,
        targetFiles.filter((file) => file.untracked).map((file) => file.path)
      )
    ])
    patch = [trackedPatch.trimEnd(), untrackedPatch.trimEnd()].filter(Boolean).join('\n')
  }

  const hygieneWarnings = scanDiffHygieneIssues(
    patch,
    targetFiles.map((file) => file.path)
  )
  const triage = patch ? summarizeDiffTriage(analyzeUnifiedDiff(patch)) : undefined
  const suggestion = buildSmartCommitMessage({
    patch,
    files: targetFiles.map((file) => ({ path: file.path, status: file.status })),
    branch: current.branch
  })

  return {
    scope,
    fileCount: targetFiles.length,
    suggestedSubject: suggestion.subject,
    suggestedBody: suggestion.body,
    suggestedMessage: suggestion.fullMessage,
    hygieneWarnings,
    ...(triage ? { triage } : {})
  }
}

async function promotionRemote(directory: string, remote: string) {
  const [fetchUrl, pushUrls] = await Promise.all([
    runGit(directory, ['remote', 'get-url', remote]),
    runGit(directory, ['remote', 'get-url', '--push', '--all', remote])
  ])
  const urls = pushUrls.trim().split('\n').filter(Boolean)
  if (urls.length !== 1) throw fail('请先为此远程仓库明确唯一的推送地址。')
  // Read the actual push destination even when it differs from the fetch URL.
  // Keep a configured URL that may contain credentials out of command arguments.
  const readRemote = urls[0] === fetchUrl.trim() ? remote : `delivery-promotion-${randomUUID()}`
  const flags =
    readRemote === remote
      ? []
      : [`--config-env=remote.${readRemote}.url=DELIVERY_GIT_PROMOTION_URL`]
  const env = flags.length ? { DELIVERY_GIT_PROMOTION_URL: urls[0] } : undefined
  if (
    flags.length &&
    (
      await runGit(directory, [...flags, 'ls-remote', '--get-url', '--', readRemote], 30_000, env)
    ).trim() !== urls[0]
  ) {
    throw fail('Git 地址重写规则导致无法核对实际推送地址，请检查远程配置。', 409)
  }
  const readBranches = async (ref?: string) => {
    const output = await runGit(
      directory,
      [...flags, 'ls-remote', '--heads', '--refs', '--', readRemote, ...(ref ? [ref] : [])],
      120_000,
      env
    )
    return output.split('\n').flatMap((line) => {
      const match = /^([a-f0-9]{40}|[a-f0-9]{64})\trefs\/heads\/(.+)$/.exec(line)
      return match && (!ref || ref === `refs/heads/${match[2]}`)
        ? [{ name: match[2], sha: match[1] }]
        : []
    })
  }
  const fetch = (targetRef: string, fetchedRef: string) =>
    runGit(
      directory,
      [
        ...flags,
        'fetch',
        '--no-tags',
        '--no-prune',
        '--no-recurse-submodules',
        '--no-write-fetch-head',
        '--refmap=',
        '--',
        readRemote,
        `${targetRef}:${fetchedRef}`
      ],
      120_000,
      env
    )
  const ensurePushUrl = async () => {
    if (
      (await runGit(directory, ['remote', 'get-url', '--push', '--all', remote])).trim() !== urls[0]
    ) {
      throw fail('远程仓库的推送地址已变化，请刷新仓库后重新确认。', 409)
    }
  }
  return { readBranches, fetch, ensurePushUrl }
}

async function promoteProjectBranch(
  current: ProjectGitSnapshot,
  remote: string,
  input: Record<string, unknown>
) {
  if (input.confirmed !== true || typeof input.revision !== 'string' || !input.revision) {
    throw fail('请核对来源提交和远端目标分支后确认合入。')
  }
  const { directory, branch: sourceBranch, head: sourceSha } = current
  if (
    !sourceBranch ||
    !sourceSha ||
    input.expectedSourceSha !== sourceSha ||
    current.sequencerState ||
    current.mergeInProgress ||
    current.counts.conflicts
  ) {
    throw fail('来源分支或提交已变化，或有 Git 操作待完成，请刷新仓库后重新确认。', 409)
  }
  const target = await validateBranchName(directory, input.targetBranch)
  if (target === sourceBranch) throw fail('请选择不同于当前开发分支的远端目标。')
  const expectedTargetSha = input.expectedTargetSha
  if (
    typeof expectedTargetSha !== 'string' ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(expectedTargetSha)
  ) {
    throw fail('请重新查询远端分支后确认目标提交。')
  }
  const destination = await promotionRemote(directory, remote)
  const targetRef = `refs/heads/${target}`
  const fetchedRef = `refs/delivery-workspace/promotion/${randomUUID()}`
  const label = `${remote}/${target}`
  const readTarget = async () => (await destination.readBranches(targetRef))[0]?.sha
  let tempDirectory: string | undefined
  let worktree: string | undefined
  try {
    try {
      await destination.fetch(targetRef, fetchedRef)
    } catch (error) {
      throw fail(`无法拉取远端 ${label}，请刷新目标分支后重试。\n${(error as Error).message}`, 409)
    }
    const targetSha = (await gitRaw(directory, ['rev-parse', '--verify', fetchedRef])).trim()
    if (targetSha !== expectedTargetSha) {
      throw fail(`远端 ${label} 已更新，请重新查询目标分支后确认合入。`, 409)
    }
    try {
      await gitRaw(directory, [
        '--no-replace-objects',
        'merge-base',
        '--is-ancestor',
        sourceSha,
        targetSha
      ])
      return `远端 ${label} 已包含 ${sourceSha.slice(0, 12)}（目标提交 ${targetSha.slice(0, 12)}）。`
    } catch (error) {
      if ((error as { code?: number }).code !== 1)
        throw fail('无法核对提交关系，请刷新仓库后重试。', 409)
    }

    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'delivery-git-promotion-'))
    worktree = path.join(tempDirectory, 'worktree')
    await runGit(
      directory,
      ['--no-replace-objects', 'worktree', 'add', '--detach', '--', worktree, targetSha],
      120_000
    )
    try {
      await runGit(
        worktree,
        [
          '--no-replace-objects',
          '-c',
          'rerere.enabled=false',
          'merge',
          '--ff',
          '--no-squash',
          '--no-edit',
          '-m',
          `合并 ${sourceBranch} 到 ${target}`,
          '--',
          sourceSha
        ],
        120_000
      )
    } catch (error) {
      const unresolved = await gitRaw(worktree, [
        'diff',
        '--name-only',
        '--diff-filter=U',
        '-z'
      ]).catch(() => '')
      if (unresolved) {
        const files = unresolved.split('\0').filter(Boolean)
        throw fail(
          `合入 ${label} 遇到 ${files.length} 个冲突文件，远端未推送。请先解决冲突后重试。\n${files.slice(0, 8).join('、')}`,
          409
        )
      }
      throw error
    }
    const resultSha = (await gitRaw(worktree, ['rev-parse', '--verify', 'HEAD'])).trim()
    // The exact lease rejects concurrent updates or deletion. Require both original
    // commits in the result before using the lease so the push only fast-forwards.
    for (const ancestor of [targetSha, sourceSha]) {
      await gitRaw(directory, [
        '--no-replace-objects',
        'merge-base',
        '--is-ancestor',
        ancestor,
        resultSha
      ]).catch(() => {
        throw fail('无法验证合并提交包含来源及目标，请核对仓库后重试。', 409)
      })
    }
    await destination.ensurePushUrl()
    let pushError: Error | undefined
    try {
      await runGit(
        directory,
        [
          'push',
          '--no-mirror',
          '--no-follow-tags',
          '--recurse-submodules=no',
          '--porcelain',
          `--force-with-lease=${targetRef}:${targetSha}`,
          '--',
          remote,
          `${resultSha}:${targetRef}`
        ],
        120_000
      )
    } catch (error) {
      pushError = error as Error
    }
    const remoteSha = await readTarget().catch(() => undefined)
    if (remoteSha !== resultSha) {
      if (remoteSha === targetSha && pushError) {
        throw fail(`远端 ${label} 尚未合入本次提交。\n${pushError.message}`, 409)
      }
      throw fail(
        `未能确认远端 ${label} 已合入 ${sourceSha.slice(0, 12)}，请重新查询目标分支后核对。${pushError ? `\n${pushError.message}` : ''}`,
        409
      )
    }
    return `已合入并回读确认 ${label}（来源 ${sourceSha.slice(0, 12)}，远端提交 ${remoteSha.slice(0, 12)}）。`
  } finally {
    if (worktree)
      await runGit(directory, ['worktree', 'remove', '--force', '--', worktree]).catch(() => {})
    if (tempDirectory) await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => {})
    await gitRaw(directory, ['update-ref', '-d', fetchedRef]).catch(() => {})
  }
}

async function executeProjectGitActionInner(
  input: Record<string, unknown>,
  sourceBackend: SourceBackend,
  delivery: { remoteStarted: boolean }
) {
  const action = String(input.action || '')
  if (action === 'clone') {
    const parent = await resolveDirectory(input.parent)
    const url = validateRemoteUrl(input.url)
    const folder = typeof input.folder === 'string' ? input.folder.trim() : ''
    if (!folder || !/^[\p{L}\p{N}_.-]{1,100}$/u.test(folder) || folder.startsWith('.')) {
      throw fail('请填写新的文件夹名称，不要包含路径分隔符。')
    }
    const destination = path.join(parent, folder)
    try {
      await fs.mkdir(destination)
    } catch (error: unknown) {
      if ((error as { code?: string }).code === 'EEXIST')
        throw fail('目标文件夹已存在，请换一个名称。', 409)
      throw error
    }
    try {
      await runGit(parent, ['clone', '--', url, destination], 120_000)
    } catch (error: unknown) {
      throw fail(`${(error as Error).message}\n目标目录已保留：${destination}。请检查后重试。`, 409)
    }
    await addProjectRootToEnv(parent)
    await sourceBackend.readLocalProjects(true).catch(() => {})
    return {
      ok: true,
      destination,
      snapshot: await readProjectGitSnapshot(destination)
    }
  }

  const selectedDirectory = await resolveDirectory(input.path)
  const root = await gitRaw(selectedDirectory, ['rev-parse', '--show-toplevel']).catch(() => {
    throw fail('当前目录不是可用的 Git 仓库。')
  })
  const directory = await fs.realpath(root.replace(/\r?\n$/, ''))
  if (action === 'commit-assist') {
    const current = await readProjectGitSnapshot(directory)
    if (!current.available || !current.isGit) throw fail('当前目录不是可用的 Git 仓库。')
    return { ok: true, snapshot: current, assist: await readCommitAssist(current) }
  }
  if (action === 'worktree-radar') {
    const current = await readProjectGitSnapshot(directory)
    if (!current.available || !current.isGit) throw fail('当前目录不是可用的 Git 仓库。')
    return { ok: true, snapshot: current, radar: await scanWorktreeConflicts(directory) }
  }
  const common = (
    await runGit(directory, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  ).trim()
  if (repoLocks.has(common)) throw fail('该仓库有 Git 操作正在执行，请稍后再试。', 409)
  repoLocks.add(common)
  try {
    const snapshotOptions = { forDelivery: action === 'deliver' }
    const current = await readProjectGitSnapshot(directory, snapshotOptions)
    if (!current.available || !current.isGit) throw fail('当前目录不是可用的 Git 仓库。')
    if (input.revision && current.revision !== input.revision) {
      throw fail('仓库状态已变化，请刷新后重新操作。', 409)
    }

    const ensureClean = () => {
      if (!current.clean || current.mergeInProgress || current.sequencerState) {
        throw fail('请先提交当前改动或处理进行中的合并/变基/摘取，再执行此操作。', 409)
      }
    }
    const ensureRemote = () => {
      const name = typeof input.remote === 'string' ? input.remote.trim() : ''
      if (!name || name.startsWith('-') || !current.remotes.some((r) => r.name === name)) {
        throw fail('请选择已连接的远程仓库。')
      }
      return name
    }
    const mergeSource = () => {
      if (!current.branch || !current.head) throw fail('请先切换到已有提交的目标分支。')
      if (
        input.expectedTargetBranch !== undefined &&
        input.expectedTargetBranch !== current.branch
      ) {
        throw fail('当前本地分支与预览目标不一致，请切换到目标分支后重新预览。', 409)
      }
      const branch = current.branches.find((b) => b.ref === input.ref)
      if (!branch || branch.current) throw fail('请选择要合入当前分支的来源分支。')
      return branch
    }

    if (action === 'merge-preview') {
      return {
        ok: true,
        snapshot: current,
        preview: await readMergePreview(current, mergeSource())
      }
    }
    if (action === 'promotion-targets') {
      const destination = await promotionRemote(directory, ensureRemote())
      const branches = await destination.readBranches()
      return { ok: true, branches: branches.filter((item) => item.name !== current.branch) }
    }

    let output = ''
    if (action === 'discard') {
      if (input.confirmed !== true || typeof input.revision !== 'string' || !input.revision) {
        throw fail('请从当前改动列表确认要丢弃的文件。')
      }
      const file = typeof input.file === 'string' ? validateRelativePath(input.file, false) : ''
      const item = current.files.find(
        (item) => item.path === file && !item.conflict && (item.unstaged || item.untracked)
      )
      if (!file || !item) throw fail('请选择一个未暂存或未跟踪的文件。', 409)
      const target = path.resolve(directory, file)
      const stat = await fs.lstat(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })
      if (stat && !stat.isFile() && !stat.isSymbolicLink())
        throw fail('只能丢弃单个文件的改动。', 409)
      const indexed = (
        await gitRaw(directory, ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', file])
      )
        .split('\0')
        .find((entry) => entry.slice(entry.indexOf('\t') + 1) === file)
      if (item.untracked) {
        if (
          !stat ||
          indexed ||
          (await fs.realpath(path.dirname(target))) !== path.dirname(target)
        ) {
          throw fail('文件位置或暂存状态已变化，请刷新后重试。', 409)
        }
        await fs.unlink(target)
      } else {
        if (!indexed || indexed.startsWith('160000 '))
          throw fail('此改动不是可恢复的单个文件。', 409)
        output = await runGit(directory, [
          '--literal-pathspecs',
          'restore',
          '--worktree',
          '--',
          file
        ])
      }
    } else if (action === 'stage-hunk' || action === 'unstage-hunk' || action === 'discard-hunk') {
      if (
        action === 'discard-hunk' &&
        (input.confirmed !== true || typeof input.revision !== 'string' || !input.revision)
      ) {
        throw fail('请从当前差异视图确认要丢弃的变更块。')
      }
      if (current.mergeInProgress || current.counts.conflicts) {
        throw fail('合并或解决冲突期间请使用整文件操作。', 409)
      }
      const file = typeof input.file === 'string' ? validateRelativePath(input.file, false) : ''
      const expectStaged = action === 'unstage-hunk'
      const item = current.files.find(
        (candidate) =>
          candidate.path === file &&
          !candidate.conflict &&
          !candidate.untracked &&
          !candidate.originalPath &&
          (expectStaged ? candidate.staged : candidate.unstaged)
      )
      if (!file || !item) {
        throw fail('当前文件状态已变化或不支持按块操作，请刷新后重试。', 409)
      }
      if (action === 'discard-hunk') {
        const target = path.resolve(directory, file)
        const stat = await fs.lstat(target).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error
        })
        if (!stat || !stat.isFile()) throw fail('只能按块丢弃普通文本文件的改动。', 409)
        const indexed = (
          await gitRaw(directory, ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', file])
        )
          .split('\0')
          .find((entry) => entry.slice(entry.indexOf('\t') + 1) === file)
        if (!indexed || indexed.startsWith('160000 '))
          throw fail('此改动不是可按块恢复的单个文件。', 409)
      }
      const hunkIndex = typeof input.hunkIndex === 'number' ? input.hunkIndex : Number.NaN
      const livePatch = await runGit(directory, [
        '--literal-pathspecs',
        'diff',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        ...(expectStaged ? ['--cached'] : []),
        '--',
        file
      ])
      const parsed = parseUnifiedDiffHunks(livePatch)
      if (
        !parsed.canStageIndividualHunks ||
        !Number.isInteger(hunkIndex) ||
        hunkIndex < 0 ||
        hunkIndex >= parsed.hunks.length
      ) {
        throw fail('所选变更块不存在或当前文件不支持按块操作，请刷新差异视图。', 409)
      }
      if (
        typeof input.hunkHeader === 'string' &&
        input.hunkHeader &&
        parsed.hunks[hunkIndex]!.header !== input.hunkHeader
      ) {
        throw fail('文件变更块位置已变化，请刷新后重新选择。', 409)
      }
      const singlePatch = buildSingleHunkPatch(parsed, hunkIndex)
      const applyArgs =
        action === 'stage-hunk'
          ? ['apply', '--cached', '--unidiff-zero', '-']
          : action === 'unstage-hunk'
            ? ['apply', '--cached', '--reverse', '--unidiff-zero', '-']
            : ['apply', '--reverse', '--unidiff-zero', '-']
      output = await runGitStdin(directory, applyArgs, singlePatch)
    } else if (action === 'stage' || action === 'unstage') {
      const rawFiles = Array.isArray(input.files) ? input.files.map(String) : []
      if (
        !rawFiles.length ||
        rawFiles.length > 200 ||
        rawFiles.some((f) => !current.files.some((item) => item.path === f))
      ) {
        throw fail('请选择当前改动列表中的文件。')
      }
      if (current.files.some((item) => item.conflict && rawFiles.includes(item.path))) {
        throw fail('请先打开冲突文件，处理后保存并标记为已解决。', 409)
      }
      for (const file of rawFiles) validateRelativePath(file, false)
      const files = [
        ...new Set(
          rawFiles.flatMap((file) => {
            const item = current.files.find((f) => f.path === file)
            return action === 'unstage' && item?.originalPath ? [file, item.originalPath] : [file]
          })
        )
      ]
      output = await runGit(
        directory,
        action === 'stage'
          ? ['--literal-pathspecs', 'add', '--', ...files]
          : current.head
            ? ['--literal-pathspecs', 'restore', '--staged', '--', ...files]
            : ['--literal-pathspecs', 'rm', '--cached', '-f', '--', ...files]
      )
    } else if (action === 'stage-all') {
      if (current.counts.conflicts) throw fail('请先逐个处理冲突文件，再全部暂存。', 409)
      // 列表只展示前 200 项；`add -A` 会暂存未展示的文件，必须由用户显式确认总数后才放行。
      if (current.truncated && input.acknowledgeTruncated !== true) {
        throw fail(
          `改动共 ${current.counts.total} 项，超过展示上限 200 项；全部暂存会包含未展示的文件，请确认后重试。`,
          409
        )
      }
      output = await runGit(directory, ['add', '-A'])
    } else if (action === 'unstage-all') {
      if (current.mergeInProgress || current.counts.conflicts)
        throw fail('请先完成或中止合并，再全部取消暂存。', 409)
      output = current.head
        ? await runGit(directory, ['restore', '--staged', '.'])
        : await runGit(directory, ['rm', '-r', '--cached', '-f', '--', '.'])
    } else if (action === 'stash-push') {
      if (!current.head) throw fail('当前仓库尚无初始提交，请先完成首次提交后再使用贮藏功能。', 409)
      if (current.mergeInProgress || current.counts.conflicts) {
        throw fail('请先完成或中止合并冲突处理，再执行贮藏。', 409)
      }
      const mode =
        input.mode === 'staged' ? 'staged' : input.mode === 'keep-index' ? 'keep-index' : 'all'
      if (mode === 'staged' && !current.counts.staged) {
        throw fail('当前没有已暂存的改动可供贮藏。')
      }
      if (mode !== 'staged' && current.clean) {
        throw fail('当前工作区干净，没有可贮藏的改动。')
      }
      const rawMessage =
        typeof input.message === 'string'
          ? input.message
              .replace(/[\r\n\0]+/g, ' ')
              .trim()
              .slice(0, 240)
          : ''
      const modeFlags =
        mode === 'staged'
          ? ['--staged']
          : mode === 'keep-index'
            ? ['--include-untracked', '--keep-index']
            : ['--include-untracked']
      output = await runGit(directory, [
        'stash',
        'push',
        ...modeFlags,
        ...(rawMessage ? ['-m', rawMessage] : [])
      ])
    } else if (action === 'stash-apply' || action === 'stash-pop' || action === 'stash-drop') {
      const rawStash =
        typeof input.stash === 'string'
          ? input.stash
          : typeof input.stashRef === 'string'
            ? input.stashRef
            : ''
      const stashRef = rawStash.trim()
      if (!/^stash@\{\d{1,3}\}$/.test(stashRef)) {
        throw fail('请选择有效的 Git 贮藏条目。')
      }
      const targetStash = current.stashes.find((item) => item.ref === stashRef)
      if (!targetStash) {
        throw fail('所选贮藏条目不存在，请刷新后重试。', 409)
      }
      if (
        typeof input.stashSha === 'string' &&
        input.stashSha &&
        targetStash.sha !== input.stashSha
      ) {
        throw fail('贮藏栈顺序已变化，请刷新后重新选择。', 409)
      }
      if (action === 'stash-drop') {
        if (input.confirmed !== true || typeof input.stashSha !== 'string' || !input.stashSha) {
          throw fail('请在贮藏列表中确认要删除的条目。')
        }
        output = await runGit(directory, ['stash', 'drop', stashRef])
      } else {
        if (current.mergeInProgress || current.counts.conflicts) {
          throw fail('当前存在未解决的冲突，请先处理后再恢复贮藏。', 409)
        }
        try {
          output = await runGit(directory, [
            'stash',
            action === 'stash-pop' ? 'pop' : 'apply',
            stashRef
          ])
        } catch (error) {
          const snapshot = await readProjectGitSnapshot(directory).catch(() => undefined)
          if (!snapshot?.counts.conflicts) throw error
          await sourceBackend.readLocalProjects(true).catch(() => {})
          return { ok: true, outcome: 'merge-conflicts', snapshot }
        }
      }
    } else if (action === 'commit') {
      // 提交只写入暂存区内容，与展示截断无关；但截断时需用户确认已核对暂存总数，避免提交未展示的已暂存文件。
      if (current.truncated && input.acknowledgeTruncated !== true) {
        throw fail(
          `改动共 ${current.counts.total} 项（已暂存 ${current.counts.staged} 项），超过展示上限 200 项；请确认已核对暂存内容后再提交。`,
          409
        )
      }
      if (current.counts.conflicts) throw fail('请先解决冲突，再提交。', 409)
      if (!current.counts.staged && !current.mergeInProgress) throw fail('请先暂存要提交的文件。')
      const message = typeof input.message === 'string' ? input.message.trim() : ''
      if (!message || message.length > 4000) throw fail('请填写提交说明。')
      if (current.mergeInProgress) {
        const changes = await gitRaw(directory, [
          'diff',
          '--cached',
          '--no-ext-diff',
          '--no-textconv',
          '--no-renames',
          '--diff-filter=ACMT',
          '--numstat',
          '-z',
          '--'
        ])
        for (const record of changes.split('\0').filter(Boolean)) {
          const firstTab = record.indexOf('\t'),
            secondTab = record.indexOf('\t', firstTab + 1)
          if (record.slice(0, firstTab) === '-') continue
          const file = record.slice(secondTab + 1)
          // Check the staged blob, not the working copy: fixing a file without
          // staging it again must not commit the old conflict markers.
          const content = await gitRaw(directory, ['show', `:${file}`])
          if (hasConflictMarkers(content))
            throw fail(`暂存文件仍有合并冲突标记，请解决并重新暂存后提交：${file}`, 409)
        }
      }
      output = await runGit(directory, ['commit', '-m', message], 120_000)
    } else if (action === 'create-branch') {
      ensureClean()
      const branch = await validateBranchName(directory, input.branch)
      await ensureNewLocalBranchName(directory, branch, current.branches)
      const start = input.startRef
        ? current.branches.find((item) => item.ref === input.startRef)
        : undefined
      if (input.startRef && !start) throw fail('基准分支已不存在，请刷新后重新选择。', 409)
      output = await runGit(directory, [
        'switch',
        '--no-track',
        '-c',
        branch,
        ...(start ? [start.sha] : [])
      ])
    } else if (action === 'switch') {
      const branch = current.branches.find((b) => b.ref === input.ref)
      if (!branch) throw fail('分支已不存在，请刷新。')
      const target = branch.remote ? branch.localBranch : branch.name
      if (target && target === current.branch) output = `当前已在分支 ${target}，无需重复切换。`
      else {
        if (branch.switchBlockedReason) throw fail(branch.switchBlockedReason, 409)
        ensureClean()
        if (branch.remote) {
          const name = branch.name.slice(branch.name.indexOf('/') + 1)
          await validateBranchName(directory, name)
          if (branch.localBranch) {
            output = await runGit(directory, ['switch', branch.localBranch])
          } else {
            await ensureNewLocalBranchName(directory, name, current.branches)
            output = await runGit(directory, ['switch', '--track', '-c', name, branch.ref])
          }
        } else {
          output = await runGit(directory, ['switch', branch.name])
        }
      }
    } else if (action === 'merge') {
      ensureClean()
      const branch = mergeSource()
      if (
        (input.expectedSourceSha !== undefined && input.expectedSourceSha !== branch.sha) ||
        (input.expectedTargetSha !== undefined && input.expectedTargetSha !== current.head)
      ) {
        throw fail('来源或目标分支已变化，请重新预览后再合并。', 409)
      }
      const strategy = input.strategy === undefined ? 'ff' : input.strategy
      if (!['ff', 'no-ff', 'ff-only'].includes(String(strategy)))
        throw fail('请选择有效的合并方式。')
      if (
        input.message !== undefined &&
        (typeof input.message !== 'string' || input.message.trim().length > 4000)
      ) {
        throw fail('合并提交说明不能超过 4000 字符。')
      }
      const message =
        typeof input.message === 'string' && input.message.trim()
          ? input.message.trim()
          : `合并 ${branch.name} 到 ${current.branch}`
      try {
        output = await runGit(
          directory,
          ['merge', `--${strategy}`, '--no-edit', '-m', message, '--', branch.sha],
          120_000
        )
      } catch (error) {
        const snapshot = await readProjectGitSnapshot(directory).catch(() => undefined)
        if (!snapshot?.mergeInProgress || !snapshot.counts.conflicts) throw error
        await sourceBackend.readLocalProjects(true).catch(() => {})
        return { ok: true, outcome: 'merge-conflicts', snapshot }
      }
    } else if (action === 'abort-merge' || action === 'abort-sequencer') {
      const seq = current.sequencerState || (current.mergeInProgress ? 'merge' : null)
      if (!seq) throw fail('当前没有进行中的合并、变基或摘取操作。')
      output = await runGit(directory, [seq, '--abort'])
    } else if (action === 'resolve-conflict') {
      if (input.confirmed !== true) {
        throw fail('请确认要对冲突文件应用的解决策略。')
      }
      const file = typeof input.file === 'string' ? validateRelativePath(input.file, false) : ''
      const item = current.files.find((candidate) => candidate.path === file && candidate.conflict)
      if (!file || !item) {
        throw fail('该文件当前不处于未解决的冲突状态，请刷新后核对。', 409)
      }
      const strategy = typeof input.strategy === 'string' ? input.strategy.trim() : ''
      if (!['ours', 'theirs', 'delete'].includes(strategy)) {
        throw fail(
          '冲突解决策略必须是 ours（采用当前分支）、theirs（采用传入分支）或 delete（删除文件）。'
        )
      }
      if (strategy === 'delete') {
        output = await runGit(directory, ['--literal-pathspecs', 'rm', '-f', '--', file])
      } else {
        const stageSlot = strategy === 'ours' ? '2' : '3'
        const stageEntries = (
          await gitRaw(directory, ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', file])
        )
          .split('\0')
          .filter(Boolean)
        const hasChosenStage = stageEntries.some((entry) => {
          const tabIdx = entry.indexOf('\t')
          if (tabIdx < 0 || entry.slice(tabIdx + 1) !== file) return false
          const parts = entry.slice(0, tabIdx).trim().split(/\s+/)
          return parts[2] === stageSlot
        })
        if (!hasChosenStage) {
          // 删改冲突（modify/delete）中所选一侧删除了该文件，直接执行 git rm 标记解决
          output = await runGit(directory, ['--literal-pathspecs', 'rm', '-f', '--', file])
        } else {
          output = await runGit(directory, [
            '--literal-pathspecs',
            'checkout',
            `--${strategy}`,
            '--',
            file
          ])
          output += await runGit(directory, ['--literal-pathspecs', 'add', '--', file])
        }
      }
    } else if (action === 'revert-commit' || action === 'cherry-pick') {
      ensureClean()
      if (action === 'revert-commit' && input.confirmed !== true) {
        throw fail('请在提交记录中确认要回滚的提交。')
      }
      const rawSha = typeof input.sha === 'string' ? input.sha.trim() : ''
      if (!/^[0-9a-f]{7,40}$/i.test(rawSha)) {
        throw fail('请输入有效的提交哈希（7–40 位十六进制 SHA）。')
      }
      const targetSha = (
        await gitRaw(directory, ['rev-parse', '--verify', `${rawSha}^{commit}`]).catch(() => '')
      ).trim()
      if (!targetSha) {
        throw fail('未找到该提交，请先 Fetch 远端或核对 SHA。', 404)
      }
      const revTokens = (await gitRaw(directory, ['rev-list', '--parents', '-n', '1', targetSha]))
        .trim()
        .split(/\s+/)
      const parents = revTokens.slice(1)
      if (parents.length > 1) {
        throw fail(
          '该提交是合并提交（含多个父提交），为避免选错主线，请在终端使用 -m 1 参数处理。',
          409
        )
      }
      if (action === 'cherry-pick' && targetSha === current.head) {
        throw fail('该提交已是当前分支最新提交，无需重复摘取。', 409)
      }
      try {
        output = await runGit(
          directory,
          action === 'revert-commit'
            ? ['revert', '--no-edit', targetSha]
            : ['cherry-pick', targetSha],
          60_000
        )
      } catch (error) {
        const porcelain = await gitRaw(directory, ['status', '--porcelain=v1', '-z']).catch(
          () => ''
        )
        const conflictPaths = parseStatusEntries(porcelain)
          .filter((f) => f.conflict)
          .map((f) => f.path)
        await gitRaw(directory, [
          action === 'revert-commit' ? 'revert' : 'cherry-pick',
          '--abort'
        ]).catch(() => {})
        if (conflictPaths.length > 0) {
          throw fail(
            `${action === 'revert-commit' ? '回滚该提交' : '摘取该提交'}时与当前分支产生代码冲突（涉及：${conflictPaths.slice(0, 5).join('、')}），已自动中止并恢复干净工作区。`,
            409
          )
        }
        throw error
      }
    } else if (action === 'fetch') {
      const remote = ensureRemote()
      if (input.branches === undefined) {
        output = await runGit(directory, ['fetch', remote], 120_000)
      } else {
        if (
          !Array.isArray(input.branches) ||
          input.branches.length !== 2 ||
          input.branches[0] === input.branches[1]
        ) {
          throw fail('请选择不同的远端来源分支和目标分支。')
        }
        const branches = await Promise.all(
          input.branches.map((branch) => validateBranchName(directory, branch))
        )
        const refspecs = branches.map(
          (branch) => `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`
        )
        output = await runGit(
          directory,
          [
            'fetch',
            '--atomic',
            '--no-tags',
            '--no-prune',
            '--no-recurse-submodules',
            '--refmap=',
            '--',
            remote,
            ...refspecs
          ],
          120_000
        )
      }
    } else if (action === 'pull') {
      ensureClean()
      if (!current.branch || !current.upstream)
        throw fail('当前分支未配置跟踪分支，请先推送并建立跟踪。')
      const trackedBranch = current.branches.find((b) => !b.remote && b.current)
      const trackedRemote = current.remotes.find((r) => r.name === trackedBranch?.upstreamRemote)
      if (!trackedRemote) throw fail('找不到跟踪分支对应的远程仓库。')
      output = await runGit(directory, ['fetch', trackedRemote.name], 120_000)
      output += await runGit(directory, [
        'merge',
        '--ff-only',
        '--',
        `refs/remotes/${current.upstream}`
      ])
    } else if (action === 'promote') {
      output = await promoteProjectBranch(current, ensureRemote(), input)
    } else if (action === 'deliver') {
      const expectedBranch = typeof input.branch === 'string' ? input.branch : ''
      if (
        !expectedBranch ||
        current.branch !== expectedBranch ||
        current.mergeInProgress ||
        current.counts.conflicts ||
        current.truncated
      ) {
        throw fail('任务分支或改动已变化，请刷新交付预览。', 409)
      }
      const name = ensureRemote(),
        targetRemote = current.remotes.find((item) => item.name === name)!
      if (targetRemote.pushUrls.length !== 1) throw fail('请先明确唯一的 Git 推送地址。')
      const files = Array.isArray(input.files) ? [...new Set(input.files.map(String))] : []
      if (
        files.length > 200 ||
        files.some((file) => !current.files.some((item) => item.path === file))
      )
        throw fail('请选择当前预览中的改动文件。')
      for (const file of files) validateRelativePath(file)
      for (const file of files) {
        const original = current.files.find((item) => item.path === file)?.originalPath
        if (original) validateRelativePath(original)
      }
      const message = typeof input.message === 'string' ? input.message.trim() : ''
      if (files.length && (!message || message.length > 4000)) throw fail('请填写提交说明。')
      if (
        await gitRaw(directory, [
          'diff',
          '--cached',
          '--name-only',
          '-z',
          '--',
          verificationArtifactDirectory
        ])
      ) {
        throw fail('暂存区包含本地验证产物，请取消暂存后重新预览。', 409)
      }
      if (current.files.some((item) => item.staged && !files.includes(item.path)))
        throw fail('暂存区存在本次未选择的文件，请先核对后重新预览。', 409)
      if (files.length) {
        // 暂存的重命名已包含旧路径删除；上面的暂存区检查保证这里只提交选定条目。
        await runGit(directory, ['--literal-pathspecs', 'add', '--', ...files])
        output += await runGit(directory, ['commit', '-m', message], 120_000)
      }
      const committed = await readProjectGitSnapshot(directory, snapshotOptions)
      if (committed.branch !== expectedBranch)
        throw fail('提交后分支发生变化，已停止推送，请核对仓库。', 409)
      const targetRef = `refs/heads/${expectedBranch}`
      const pushUrl = (await runGit(directory, ['remote', 'get-url', '--push', name])).trim()
      const readRemoteSha = async () =>
        (await runGit(directory, ['ls-remote', '--heads', pushUrl, targetRef], 120_000))
          .trim()
          .split(/\s+/)[0]
      delivery.remoteStarted = true
      try {
        output += await runGit(
          directory,
          [
            'push',
            '--no-force',
            '--no-mirror',
            '--porcelain',
            '--set-upstream',
            name,
            `HEAD:${targetRef}`
          ],
          120_000
        )
      } catch (error) {
        // 连接中断也可能发生在服务端接收之后；只读核对，绝不自动重发 push。
        const remoteSha = await readRemoteSha().catch(() => undefined)
        if (remoteSha === committed.head)
          output += '推送命令未正常返回，已回读确认远端任务分支为本次提交。'
        else if (remoteSha !== undefined) {
          delivery.remoteStarted = false
          throw fail(
            `${error instanceof Error ? error.message : 'Git 推送未完成。'}\n已核对远端尚未指向本次提交，本地提交已保留；请重新预览后重试推送。`,
            409
          )
        } else if ((error as { gitPushRejected?: boolean }).gitPushRejected) {
          delivery.remoteStarted = false
          throw error
        } else throw error
      }
      const remoteSha = await readRemoteSha()
      if (!remoteSha || remoteSha !== committed.head)
        throw fail('Git 已请求推送，但远端回读未能核对，请先核对目标分支，勿重复提交。', 409)
    } else if (action === 'push') {
      if (!current.branch || current.mergeInProgress || current.counts.conflicts) {
        throw fail('请先完成当前分支与冲突处理。')
      }
      const name = ensureRemote()
      const targetRemote = current.remotes.find((r) => r.name === name)
      if (!targetRemote || targetRemote.pushUrls.length !== 1) {
        throw fail('此远程配置了多个推送地址，请先在 Git 中明确唯一目标。')
      }
      const trackedBranch = current.branches.find((b) => !b.remote && b.current)
      const targetRef =
        trackedBranch?.upstreamRemote === name &&
        trackedBranch.upstreamRef.startsWith('refs/heads/')
          ? trackedBranch.upstreamRef
          : `refs/heads/${current.branch}`
      output = await runGit(
        directory,
        [
          'push',
          '--no-force',
          '--no-mirror',
          '--porcelain',
          '--set-upstream',
          name,
          `HEAD:${targetRef}`
        ],
        120_000
      )
    } else if (action === 'connect' || action === 'update-remote') {
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(name)) throw fail('远程名称格式不正确。')
      const existing = current.remotes.some((r) => r.name === name)
      if (action === 'connect' && existing) throw fail('该远程名称已存在，请使用修改连接。')
      if (action === 'update-remote' && !existing)
        throw fail('要修改的远程仓库已不存在，请刷新后重试。')
      const url = validateRemoteUrl(input.url)
      await runGit(directory, ['ls-remote', '--heads', url], 120_000)
      output = await runGit(directory, [
        'remote',
        action === 'connect' ? 'add' : 'set-url',
        name,
        url
      ])
    } else if (action === 'test-remote') {
      const branchesCount = (
        await runGit(directory, ['ls-remote', '--heads', ensureRemote()], 120_000)
      )
        .split('\n')
        .filter(Boolean).length
      output = `${branchesCount} 个远端分支，连接成功。`
    } else {
      throw fail('不支持该 Git 操作。')
    }

    // 暂存类操作只改索引或单个文件，不影响项目列表的分支信息；全盘项目重扫放到后台，不再占用仓库锁和接口耗时。
    if (indexOnlyActions.has(action)) void sourceBackend.readLocalProjects(true).catch(() => {})
    else await sourceBackend.readLocalProjects(true).catch(() => {})
    return {
      ok: true,
      output: redact(output).slice(0, 10_000),
      snapshot: await readProjectGitSnapshot(directory, snapshotOptions)
    }
  } finally {
    repoLocks.delete(common)
  }
}

function getEnvFilePath(): string {
  return process.env.DELIVERY_CREDENTIALS_FILE || path.resolve(process.cwd(), '.env.local')
}

function getConfiguredRoots(): string[] {
  const raw = String(process.env.LOCAL_PROJECT_ROOTS || '')
    .split(path.delimiter)
    .map((item) => item.trim())
    .filter(Boolean)
  const roots = raw.length
    ? raw
    : [path.join(os.homedir(), 'Desktop'), path.join(os.homedir(), 'Documents')]
  return [...new Set(roots.map((item) => path.resolve(item)))]
}

export function sanitizeEnvLineValue(key: string, value: string): string {
  if (!/^[A-Z][A-Z0-9_]{0,120}$/.test(key)) {
    throw fail('配置项键名格式无效。')
  }
  if (/[\r\n\0]/.test(value)) {
    throw fail(`配置项 ${key} 不能包含换行符或空字符。`)
  }
  return value
}

async function persistEnvUpdates(updates: Record<string, string | undefined>) {
  for (const [key, val] of Object.entries(updates)) {
    if (val !== undefined) sanitizeEnvLineValue(key, val)
  }
  const envFile = getEnvFilePath()
  let content = ''
  try {
    content = await fs.readFile(envFile, 'utf8')
  } catch {
    content = ''
  }
  const lines = content ? content.split(/\r?\n/) : []
  const handled = new Set<string>()
  const nextLines = lines.map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/)
    if (!match) return line
    const key = match[1]
    if (!Object.hasOwn(updates, key)) return line
    handled.add(key)
    const val = updates[key]
    return val === undefined ? line : `${key}=${val}`
  })
  for (const [key, val] of Object.entries(updates)) {
    if (!handled.has(key) && val !== undefined) {
      nextLines.push(`${key}=${val}`)
    }
  }
  await fs.mkdir(path.dirname(envFile), { recursive: true, mode: 0o700 })
  const tmpFile = `${envFile}.${process.pid}.tmp`
  await fs.writeFile(
    tmpFile,
    `${nextLines.filter((line, idx, arr) => idx < arr.length - 1 || line !== '').join('\n')}\n`,
    { mode: 0o600 }
  )
  await fs.chmod(tmpFile, 0o600).catch(() => {})
  await fs.rename(tmpFile, envFile)
}

async function addProjectRootToEnv(directory: string) {
  const roots = getConfiguredRoots()
  if (!roots.includes(directory)) {
    const nextRoots = [...roots, directory]
    process.env.LOCAL_PROJECT_ROOTS = nextRoots.join(path.delimiter)
    await persistEnvUpdates({ LOCAL_PROJECT_ROOTS: process.env.LOCAL_PROJECT_ROOTS })
  }
}

export function readShareConfig() {
  const hasJiraToken = Boolean(
    process.env.JIRA_API_TOKEN ||
    process.env.JIRA_AUTH_HEADER ||
    process.env.JIRA_COOKIE ||
    process.env.JIRA_KEYCHAIN_SERVICE
  )
  return {
    jiraBaseUrl: (process.env.JIRA_BASE_URL || 'https://jira.hahabianli.com').replace(/\/+$/, ''),
    jiraUsername: process.env.JIRA_USERNAME || '',
    hasJiraToken,
    projectRoots: getConfiguredRoots(),
    credentialsFile: getEnvFilePath()
  }
}

export async function updateShareConfig(
  input: Record<string, unknown>,
  sourceBackend: SourceBackend
) {
  const action = String(input.action || 'save')
  if (
    !['add-root', 'remove-root'].includes(action) &&
    process.env.DELIVERY_PLUGIN_JIRA_MANAGED === 'true'
  ) {
    throw fail('Jira 已由接入插件管理，请在设置中的插件卡片修改连接。')
  }

  if (action === 'add-root') {
    const directory = await resolveDirectory(input.path)
    await addProjectRootToEnv(directory)
    const projects = await sourceBackend.readLocalProjects(true)
    return {
      ok: true,
      message: `已添加项目目录：${directory}`,
      config: readShareConfig(),
      projectCount: projects.projects.length
    }
  }

  if (action === 'remove-root') {
    const target = typeof input.path === 'string' ? path.resolve(input.path.trim()) : ''
    const roots = getConfiguredRoots().filter((item) => item !== target)
    if (!roots.length) throw fail('至少需要保留一个本地项目扫描目录。')
    process.env.LOCAL_PROJECT_ROOTS = roots.join(path.delimiter)
    await persistEnvUpdates({ LOCAL_PROJECT_ROOTS: process.env.LOCAL_PROJECT_ROOTS })
    const projects = await sourceBackend.readLocalProjects(true)
    return {
      ok: true,
      message: `已移除扫描目录：${target}`,
      config: readShareConfig(),
      projectCount: projects.projects.length
    }
  }

  if (action === 'test-jira') {
    const rawUrl =
      typeof input.jiraBaseUrl === 'string' && input.jiraBaseUrl.trim()
        ? input.jiraBaseUrl.trim()
        : process.env.JIRA_BASE_URL || 'https://jira.hahabianli.com'
    let parsedUrl: URL
    try {
      parsedUrl = new URL(rawUrl)
    } catch {
      throw fail('请输入有效的 Jira 地址（例如 https://jira.example.com）。')
    }
    const baseUrl = parsedUrl.origin
    const username =
      typeof input.jiraUsername === 'string'
        ? input.jiraUsername.trim()
        : process.env.JIRA_USERNAME || ''
    const token =
      typeof input.jiraApiToken === 'string' && input.jiraApiToken.trim()
        ? input.jiraApiToken.trim()
        : process.env.JIRA_API_TOKEN || ''

    let authorization = process.env.JIRA_AUTH_HEADER || ''
    if (token) {
      authorization = username
        ? `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}`
        : `Bearer ${token}`
    }
    if (!authorization) throw fail('请先填写 Jira API Token 或密码。')

    const response = await fetch(`${baseUrl}/rest/api/2/myself`, {
      headers: { Authorization: authorization, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000)
    }).catch((error: Error) => {
      throw fail(`连接 Jira 失败：${error.message}`)
    })
    if (!response.ok) {
      throw fail(`Jira 认证未通过（HTTP ${response.status}），请检查地址、用户名和 Token。`)
    }
    const profile = (await response.json()) as {
      displayName?: string
      name?: string
      emailAddress?: string
    }
    return {
      ok: true,
      message: `Jira 连接成功：${profile.displayName || profile.name || '已认证'}${profile.emailAddress ? ` (${profile.emailAddress})` : ''}`,
      user: profile
    }
  }

  const updates: Record<string, string | undefined> = {}
  if (typeof input.jiraBaseUrl === 'string' && input.jiraBaseUrl.trim()) {
    try {
      const parsed = new URL(input.jiraBaseUrl.trim())
      process.env.JIRA_BASE_URL = parsed.origin
      updates.JIRA_BASE_URL = parsed.origin
    } catch {
      throw fail('请输入有效的 Jira 地址（例如 https://jira.example.com）。')
    }
  }
  if (typeof input.jiraUsername === 'string') {
    process.env.JIRA_USERNAME = input.jiraUsername.trim()
    updates.JIRA_USERNAME = process.env.JIRA_USERNAME
  }
  if (typeof input.jiraApiToken === 'string' && input.jiraApiToken.trim()) {
    process.env.JIRA_API_TOKEN = input.jiraApiToken.trim()
    updates.JIRA_API_TOKEN = process.env.JIRA_API_TOKEN
    if (!process.env.JIRA_USERNAME) {
      process.env.JIRA_AUTH_HEADER = `Bearer ${process.env.JIRA_API_TOKEN}`
      updates.JIRA_AUTH_HEADER = process.env.JIRA_AUTH_HEADER
    } else {
      delete process.env.JIRA_AUTH_HEADER
      updates.JIRA_AUTH_HEADER = ''
    }
  }
  if (Array.isArray(input.projectRoots)) {
    const validRoots: string[] = []
    for (const item of input.projectRoots) {
      if (typeof item === 'string' && item.trim()) {
        validRoots.push(await resolveDirectory(item))
      }
    }
    if (validRoots.length) {
      process.env.LOCAL_PROJECT_ROOTS = [...new Set(validRoots)].join(path.delimiter)
      updates.LOCAL_PROJECT_ROOTS = process.env.LOCAL_PROJECT_ROOTS
    }
  }

  await persistEnvUpdates(updates)
  if (updates.LOCAL_PROJECT_ROOTS) {
    await sourceBackend.readLocalProjects(true)
  }
  return {
    ok: true,
    message: '连接与目录配置已保存并立即生效。',
    config: readShareConfig()
  }
}
