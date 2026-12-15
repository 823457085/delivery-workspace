import type { DeliveryProjectGroup } from '@/components/delivery/lib/delivery-project-catalog'
import {
  folderBasename,
  normalizeProjectFsPath
} from '@/components/delivery/lib/delivery-project-catalog'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { isWorktreeRetiredByRemoval } from '../../../../../shared/worktree/removal/removal-visibility'
import type { Worktree } from '../../../../../shared/worktree/types'

export type RightSidebarProjectItem = {
  path: string
  displayName: string
  folderName: string
  branch: string | null
  worktreeId: string | null
  repoId: string | null
  isPrimary: boolean
  inSession: boolean
  touchedFileCount: number
  gitChangeCount: number | null
  dirty: boolean
}

export type RightSidebarMultiProjectModel = {
  sessionProjects: RightSidebarProjectItem[]
}

export type ResolveRightSidebarProjectsInput = {
  activeWorktree: Worktree | null
  activeRepo: Repo | null
  repos: readonly Repo[]
  worktreesByRepo: Readonly<Record<string, readonly Worktree[]>>
  gitStatusByWorktree: Readonly<Record<string, readonly GitStatusEntry[]>>
  catalogGroups: readonly DeliveryProjectGroup[]
  touchedFilePaths: readonly string[]
  referencedFilePaths?: readonly string[]
}

type CandidateRoot = Omit<RightSidebarProjectItem, 'isPrimary' | 'inSession' | 'touchedFileCount'>

const TRANSIENT_PATH_MARKERS = [
  '/var/folders/',
  '/private/var/folders/',
  '/tmp/',
  '/private/tmp/',
  '/.local/data/',
  '/delivery-backend-data/'
] as const

const TICKET_FOLDER_RE = /^[A-Z]+-\d+$/i

export function isTransientTempFilePath(rawPath: string): boolean {
  const normalized = normalizeProjectFsPath(rawPath)
  if (!normalized || normalized === '/tmp' || normalized === '/private/tmp') {
    return true
  }
  return TRANSIENT_PATH_MARKERS.some((marker) => normalized.includes(marker))
}

const isPathInsideRoot = (filePath: string, rootPath: string): boolean =>
  filePath === rootPath || filePath.startsWith(`${rootPath}/`)

const parentDirOf = (p: string): string => {
  const idx = p.lastIndexOf('/')
  return idx <= 0 ? p : p.slice(0, idx)
}

function resolveSessionPath(rawPath: string, primaryRootPath: string | null): string | null {
  const trimmed = rawPath.trim()
  if (!trimmed) {
    return null
  }
  if (trimmed.startsWith('/')) {
    const normalized = normalizeProjectFsPath(trimmed)
    return isTransientTempFilePath(normalized) ? null : normalized
  }
  if (!primaryRootPath) {
    return null
  }
  const cleanRel = trimmed.replace(/^\.\//, '')
  if (!cleanRel || cleanRel.startsWith('..')) {
    return null
  }
  const joined = normalizeProjectFsPath(`${primaryRootPath}/${cleanRel}`)
  return isTransientTempFilePath(joined) ? null : joined
}

const normalizeBranch = (branch: string | undefined): string | null =>
  (branch ?? '').trim().replace(/^refs\/heads\//, '') || null

function formatCatalogCheckoutName(
  group: DeliveryProjectGroup,
  checkoutPath: string,
  checkoutDisplayName: string,
  folderName: string
): string {
  const baseName = checkoutDisplayName || group.name || folderName
  const isMainCheckout = checkoutPath === group.primaryPath
  const distinctFolder = Boolean(folderName) && folderName.toLowerCase() !== baseName.toLowerCase()
  if (distinctFolder && (!isMainCheckout || TICKET_FOLDER_RE.test(folderName))) {
    return `${baseName} · ${folderName}`
  }
  return baseName
}

function buildCandidateRoots(
  input: Pick<
    ResolveRightSidebarProjectsInput,
    'repos' | 'worktreesByRepo' | 'gitStatusByWorktree' | 'catalogGroups'
  >,
  primaryRootPath: string | null
): Map<string, CandidateRoot> {
  const candidates = new Map<string, CandidateRoot>()
  const repoById = new Map(input.repos.map((repo) => [repo.id, repo]))

  for (const group of input.catalogGroups) {
    for (const checkout of group.checkouts) {
      const path = normalizeProjectFsPath(checkout.path)
      if (!path || isTransientTempFilePath(path)) {
        continue
      }
      const folderName = checkout.folderName || folderBasename(path)
      candidates.set(path, {
        path,
        displayName: formatCatalogCheckoutName(group, path, checkout.displayName, folderName),
        folderName,
        branch: checkout.branch || null,
        worktreeId: null,
        repoId: null,
        gitChangeCount: null,
        dirty: !checkout.clean
      })
    }
  }

  for (const worktrees of Object.values(input.worktreesByRepo)) {
    const liveWorktrees = worktrees.filter((item) => !isWorktreeRetiredByRemoval(item))
    for (const worktree of liveWorktrees) {
      const repo = repoById.get(worktree.repoId)
      if (repo?.connectionId) {
        continue
      }
      const path = normalizeProjectFsPath(worktree.taskFolderRoot ?? worktree.path)
      if (!path || (isTransientTempFilePath(path) && path !== primaryRootPath)) {
        continue
      }
      const existing = candidates.get(path)
      const folderName = folderBasename(path)
      const gitEntries = input.gitStatusByWorktree[worktree.id]
      const gitChangeCount = gitEntries !== undefined ? gitEntries.length : null
      const wtName = worktree.displayName?.trim()
      const useWtName = wtName && wtName !== repo?.displayName?.trim() && liveWorktrees.length > 1
      candidates.set(path, {
        path,
        displayName:
          existing?.displayName ||
          (useWtName ? wtName : repo?.displayName?.trim()) ||
          wtName ||
          folderName,
        folderName,
        branch: normalizeBranch(worktree.branch) ?? existing?.branch ?? null,
        worktreeId: worktree.id,
        repoId: worktree.repoId,
        gitChangeCount,
        dirty: gitChangeCount !== null ? gitChangeCount > 0 : (existing?.dirty ?? false)
      })
    }
  }
  return candidates
}

function collapseUnmatchedDirectories(files: readonly string[]): Map<string, number> {
  const dirs = files.map(parentDirOf)
  const uniqueDirs = Array.from(new Set(dirs)).sort((a, b) => a.length - b.length)
  const chosenRoots: string[] = []
  for (const dir of uniqueDirs) {
    const ancestor = chosenRoots.find(
      (root) => root.split('/').filter(Boolean).length >= 3 && isPathInsideRoot(dir, root)
    )
    if (!ancestor) {
      chosenRoots.push(dir)
    }
  }
  const counts = new Map<string, number>()
  for (const dir of dirs) {
    const owner = chosenRoots.find((root) => isPathInsideRoot(dir, root)) ?? dir
    counts.set(owner, (counts.get(owner) ?? 0) + 1)
  }
  return counts
}

function toProjectItem(
  candidate: CandidateRoot,
  overrides: Pick<RightSidebarProjectItem, 'isPrimary' | 'inSession' | 'touchedFileCount' | 'dirty'>
): RightSidebarProjectItem {
  return {
    path: candidate.path,
    displayName: candidate.displayName,
    folderName: candidate.folderName,
    branch: candidate.branch,
    worktreeId: candidate.worktreeId,
    repoId: candidate.repoId,
    gitChangeCount: candidate.gitChangeCount,
    ...overrides
  }
}

export function resolveRightSidebarProjects(
  input: ResolveRightSidebarProjectsInput
): RightSidebarMultiProjectModel {
  const primaryRootPath = input.activeWorktree
    ? normalizeProjectFsPath(input.activeWorktree.taskFolderRoot ?? input.activeWorktree.path)
    : null
  const candidates = buildCandidateRoots(input, primaryRootPath)

  if (primaryRootPath && input.activeWorktree && !candidates.has(primaryRootPath)) {
    const folderName = folderBasename(primaryRootPath)
    const gitEntries = input.gitStatusByWorktree[input.activeWorktree.id]
    const gitChangeCount = gitEntries !== undefined ? gitEntries.length : null
    candidates.set(primaryRootPath, {
      path: primaryRootPath,
      displayName:
        input.activeRepo?.displayName?.trim() ||
        input.activeWorktree.displayName?.trim() ||
        folderName,
      folderName,
      branch: normalizeBranch(input.activeWorktree.branch),
      worktreeId: input.activeWorktree.id,
      repoId: input.activeWorktree.repoId,
      gitChangeCount,
      dirty: gitChangeCount !== null ? gitChangeCount > 0 : false
    })
  }

  const sortedRoots = Array.from(candidates.keys()).sort((a, b) => b.length - a.length)
  const uniqueFiles = new Set<string>()
  for (const rawPath of input.touchedFilePaths) {
    const resolved = resolveSessionPath(rawPath, primaryRootPath)
    if (resolved) {
      uniqueFiles.add(resolved)
    }
  }
  const matchedCounts = new Map<string, number>()
  const unmatchedFiles: string[] = []
  for (const filePath of uniqueFiles) {
    const matchedRoot = sortedRoots.find((root) => isPathInsideRoot(filePath, root))
    if (matchedRoot) {
      matchedCounts.set(matchedRoot, (matchedCounts.get(matchedRoot) ?? 0) + 1)
    } else {
      unmatchedFiles.push(filePath)
    }
  }
  const shellReferencedDirtyRoots = new Set<string>()
  for (const rawRef of input.referencedFilePaths ?? []) {
    const resolved = resolveSessionPath(rawRef, primaryRootPath)
    const matchedRoot = resolved
      ? sortedRoots.find((root) => isPathInsideRoot(resolved, root))
      : undefined
    if (
      matchedRoot &&
      matchedRoot !== primaryRootPath &&
      !matchedCounts.has(matchedRoot) &&
      candidates.get(matchedRoot)?.dirty
    ) {
      shellReferencedDirtyRoots.add(matchedRoot)
    }
  }
  const sessionProjects: RightSidebarProjectItem[] = []
  const sessionPaths = new Set<string>()
  const primary = primaryRootPath ? candidates.get(primaryRootPath) : undefined
  if (primaryRootPath && primary) {
    const touchedFileCount = matchedCounts.get(primaryRootPath) ?? 0
    sessionProjects.push(
      toProjectItem(primary, {
        isPrimary: true,
        inSession: true,
        touchedFileCount,
        dirty: primary.dirty || touchedFileCount > 0
      })
    )
    sessionPaths.add(primaryRootPath)
  }
  const secondaryItems: RightSidebarProjectItem[] = []
  const addSecondary = (rootPath: string, touchedFileCount: number): void => {
    const candidate = !sessionPaths.has(rootPath) ? candidates.get(rootPath) : undefined
    if (!candidate) {
      return
    }
    sessionPaths.add(rootPath)
    secondaryItems.push(
      toProjectItem(candidate, { isPrimary: false, inSession: true, touchedFileCount, dirty: true })
    )
  }
  for (const [rootPath, count] of matchedCounts.entries()) {
    addSecondary(rootPath, count)
  }
  for (const rootPath of shellReferencedDirtyRoots) {
    addSecondary(rootPath, 0)
  }
  for (const [dirPath, count] of collapseUnmatchedDirectories(unmatchedFiles).entries()) {
    if (sessionPaths.has(dirPath)) {
      continue
    }
    sessionPaths.add(dirPath)
    const folderName = folderBasename(dirPath)
    secondaryItems.push({
      path: dirPath,
      displayName: folderName || dirPath,
      folderName,
      branch: null,
      worktreeId: null,
      repoId: null,
      isPrimary: false,
      inSession: true,
      touchedFileCount: count,
      gitChangeCount: null,
      dirty: true
    })
  }
  secondaryItems.sort(
    (a, b) =>
      b.touchedFileCount - a.touchedFileCount || a.displayName.localeCompare(b.displayName, 'zh-CN')
  )
  sessionProjects.push(...secondaryItems)
  return { sessionProjects }
}
