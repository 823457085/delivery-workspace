import { useAppStore } from '@/store/index'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { setAiVaultSidebarPreferredScope } from '@/components/right-sidebar/ai-vault/scope/ai-vault-panel-transient-state'
import { getDeliveryStatus } from './delivery-client'
import {
  folderBasename,
  isTaskWorktreePath,
  normalizeProjectFsPath,
  refreshDeliveryProjectCatalog
} from './delivery-project-catalog'

export const SCRATCH_WORKSPACE_DISPLAY_NAME = '通用对话'
const BOOTSTRAP_STORAGE_KEY = 'orca-delivery:workspaces-bootstrapped:v2'
let bootstrapInflight: Promise<void> | null = null

async function cleanupLegacyTaskWorktreeRepos(): Promise<boolean> {
  if (!window.api?.repos?.removeForHost) {
    return false
  }
  const state = useAppStore.getState()
  const polluted = state.repos.filter((repo) => {
    if (repo.kind === 'folder') {
      return false
    }
    const cleanPath = normalizeProjectFsPath(repo.path)
    return isTaskWorktreePath(cleanPath) && repo.displayName === folderBasename(cleanPath)
  })
  if (polluted.length === 0) {
    return false
  }
  for (const repo of polluted) {
    await window.api.repos
      .removeForHost({ repoId: repo.id, hostId: repo.executionHostId || LOCAL_EXECUTION_HOST_ID })
      .catch(() => null)
  }
  return true
}

export async function bootstrapOrcaWorkspacesFromDelivery(force = false): Promise<void> {
  if (bootstrapInflight) {
    return bootstrapInflight
  }
  const alreadyMigrated =
    typeof localStorage !== 'undefined' && localStorage.getItem(BOOTSTRAP_STORAGE_KEY) === '1'
  if (!force && alreadyMigrated) {
    void refreshDeliveryProjectCatalog()
    return
  }
  if (!window.api?.repos?.add) {
    return
  }

  bootstrapInflight = (async () => {
    try {
      const [status, groups] = await Promise.all([
        getDeliveryStatus(false).catch(() => null),
        refreshDeliveryProjectCatalog(true)
      ])

      const cleanedLegacy = await cleanupLegacyTaskWorktreeRepos()
      if (cleanedLegacy) {
        await useAppStore.getState().fetchReposForAllHosts()
      }
      const freshBeforeAdd = useAppStore.getState()

      const workspaceDir = normalizeProjectFsPath(status?.workspaceDir || '')
      if (
        workspaceDir &&
        !freshBeforeAdd.repos.some((r) => normalizeProjectFsPath(r.path) === workspaceDir)
      ) {
        await window.api.repos
          .add({ path: workspaceDir, kind: 'folder', displayName: SCRATCH_WORKSPACE_DISPLAY_NAME })
          .catch(() => null)
      }

      const existingGitPaths = new Set(
        freshBeforeAdd.repos
          .filter((r) => r.kind !== 'folder')
          .map((r) => normalizeProjectFsPath(r.path))
      )
      if (existingGitPaths.size === 0) {
        const cleanMainProjects = groups.filter((g) => g.hasRealMainCheckout).slice(0, 3)
        for (const item of cleanMainProjects) {
          if (!existingGitPaths.has(item.primaryPath)) {
            existingGitPaths.add(item.primaryPath)
            await window.api.repos
              .add({ path: item.primaryPath, kind: 'git', displayName: item.name })
              .catch(() => null)
          }
        }
      }

      await useAppStore.getState().fetchReposForAllHosts()
      await useAppStore.getState().fetchAllWorktrees()

      const fresh = useAppStore.getState()
      const allWorktrees = Object.values(fresh.worktreesByRepo).flat()
      const scratchRepo = workspaceDir
        ? fresh.repos.find((r) => normalizeProjectFsPath(r.path) === workspaceDir)
        : undefined
      const preferredWorktree =
        (scratchRepo ? fresh.worktreesByRepo[scratchRepo.id]?.[0] : undefined) ?? allWorktrees[0]
      const activeStillExists = allWorktrees.some((w) => w.id === fresh.activeWorktreeId)
      if ((!fresh.activeWorktreeId || !activeStillExists) && preferredWorktree) {
        fresh.setActiveWorktree(preferredWorktree.id, undefined, { skipActivationSpawn: true })
      }
      setAiVaultSidebarPreferredScope('all')
      if (fresh.rightSidebarTab === 'vault') {
        fresh.setRightSidebarTab('explorer')
      }
      fresh.setRightSidebarOpen(false)
      if (typeof localStorage !== 'undefined' && status?.connected && groups.length > 0) {
        localStorage.setItem(BOOTSTRAP_STORAGE_KEY, '1')
      }
    } finally {
      bootstrapInflight = null
    }
  })()

  return bootstrapInflight
}
