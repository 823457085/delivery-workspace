import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import {
  normalizeProjectFsPath,
  useDeliveryProjectCatalog
} from '@/components/delivery/lib/delivery-project-catalog'
import { useSourceControlWatchConsumer } from '@/components/editor/external-changes/watching/source-control-watch-consumers'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { attachedWorktreeOwnerKey } from '../folder-workspaces/folder-workspace-attached-worktrees'
import {
  SourceControlScopeProvider,
  type SourceControlScope
} from '../source-control/panel/worktree-scope'
import { useWorktreeGitStatusObservation } from '../source-control/sync/use-worktree-git-status-observation'
import { sourceControlFileWatchRuntimeEnvironmentId } from '../source-control/sync/worktree-git-owner-target'
import {
  resolveRightSidebarProjects,
  type RightSidebarProjectItem
} from './right-sidebar-multi-project-resolver'
import {
  ensureRightSidebarScopeForPath,
  findExistingWorktreeScopeForPath,
  pruneClosedRightSidebarReporters,
  RIGHT_SIDEBAR_ALL_SESSION_PROJECTS,
  setRightSidebarInspectedProject,
  useRightSidebarInspectedProject,
  useRightSidebarSessionPaths
} from './right-sidebar-multi-project-store'
import { RightSidebarAllProjectsSourceControl } from './RightSidebarAllProjectsSourceControl'
import { RightSidebarProjectSwitcher } from './RightSidebarProjectSwitcher'

function InspectedWorktreeObserver({
  owner,
  enabled
}: {
  owner: SourceControlScope
  enabled: boolean
}): null {
  const huge = useAppStore((state) => state.gitStatusHugeByWorktree[owner.worktreeId])
  useWorktreeGitStatusObservation(owner, { enabled })
  const watchRuntimeEnvironmentId = useAppStore((state) =>
    sourceControlFileWatchRuntimeEnvironmentId(state, owner)
  )
  useSourceControlWatchConsumer(
    `inspected-right-sidebar:${attachedWorktreeOwnerKey(owner)}`,
    enabled && !huge && !isFolderRepo(owner.repo) && watchRuntimeEnvironmentId !== undefined
      ? {
          worktreeId: owner.worktreeId,
          worktreePath: owner.worktree.path,
          connectionId: owner.repo.connectionId ?? undefined,
          runtimeEnvironmentId: watchRuntimeEnvironmentId
        }
      : null
  )
  return null
}

type RightSidebarMultiProjectHostProps = {
  mode: 'explorer' | 'source-control'
  rightSidebarOpen: boolean
  renderExplorer: (props?: {
    inspectedWorktreeId?: string | null
    placementWorkspaceId?: string | null
  }) => React.ReactNode
  renderSourceControl: () => React.ReactNode
}

export function RightSidebarMultiProjectHost({
  mode,
  rightSidebarOpen,
  renderExplorer,
  renderSourceControl
}: RightSidebarMultiProjectHostProps): React.JSX.Element {
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeWorktree = useActiveWorktree()
  const activeRepo = useRepoById(activeWorktree?.repoId ?? null)
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const gitStatusByWorktree = useAppStore((s) => s.gitStatusByWorktree)
  const activeUnifiedTabs = useAppStore((s) =>
    activeWorktreeId ? s.unifiedTabsByWorktree[activeWorktreeId] : undefined
  )
  const pendingExplorerReveal = useAppStore((s) => s.pendingExplorerReveal)
  const catalog = useDeliveryProjectCatalog()
  const sessionPaths = useRightSidebarSessionPaths(activeWorktreeId)
  const inspectedTarget = useRightSidebarInspectedProject(activeWorktreeId)
  const [loadingPath, setLoadingPath] = useState<string | null>(null)

  const primaryRootPath = activeWorktree
    ? normalizeProjectFsPath(activeWorktree.taskFolderRoot ?? activeWorktree.path)
    : null

  const { sessionProjects } = useMemo(
    () =>
      resolveRightSidebarProjects({
        activeWorktree,
        activeRepo,
        repos,
        worktreesByRepo,
        gitStatusByWorktree,
        catalogGroups: catalog.projects,
        touchedFilePaths: sessionPaths.touchedFiles,
        referencedFilePaths: sessionPaths.referencedPaths
      }),
    [
      activeRepo,
      activeWorktree,
      catalog.projects,
      gitStatusByWorktree,
      repos,
      sessionPaths.referencedPaths,
      sessionPaths.touchedFiles,
      worktreesByRepo
    ]
  )

  const hasMultipleSessionProjects = sessionProjects.length > 1
  const isInspectingAll =
    mode === 'source-control' &&
    hasMultipleSessionProjects &&
    (inspectedTarget === null || inspectedTarget === RIGHT_SIDEBAR_ALL_SESSION_PROJECTS)

  const inspectedPath =
    hasMultipleSessionProjects &&
    inspectedTarget &&
    inspectedTarget !== RIGHT_SIDEBAR_ALL_SESSION_PROJECTS &&
    inspectedTarget !== primaryRootPath &&
    sessionProjects.some((item) => item.path === inspectedTarget)
      ? inspectedTarget
      : null

  const inspectedScope = useMemo(() => {
    if (!inspectedPath || !activeWorktreeId) {
      return null
    }
    return findExistingWorktreeScopeForPath(inspectedPath, activeWorktreeId, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorktreeId, inspectedPath, repos, worktreesByRepo])

  useEffect(() => {
    if (!activeWorktreeId || !activeUnifiedTabs) {
      return
    }
    pruneClosedRightSidebarReporters(
      activeWorktreeId,
      new Set(activeUnifiedTabs.map((tab) => tab.id))
    )
  }, [activeUnifiedTabs, activeWorktreeId])

  useEffect(() => {
    if (!activeWorktreeId || !pendingExplorerReveal || !hasMultipleSessionProjects) {
      return
    }
    const matched = sessionProjects.find(
      (item) => item.worktreeId === pendingExplorerReveal.worktreeId
    )
    if (matched) {
      setRightSidebarInspectedProject(activeWorktreeId, matched.path)
    }
  }, [activeWorktreeId, hasMultipleSessionProjects, pendingExplorerReveal, sessionProjects])

  useEffect(() => {
    if (!activeWorktreeId || !inspectedPath || inspectedScope) {
      return
    }
    let cancelled = false
    setLoadingPath(inspectedPath)
    const label = sessionProjects.find((item) => item.path === inspectedPath)?.displayName
    void ensureRightSidebarScopeForPath(inspectedPath, label, activeWorktreeId, false)
      .then((resolved) => {
        if (cancelled) {
          return
        }
        if (resolved) {
          if (resolved.resolvedPath !== inspectedPath) {
            setRightSidebarInspectedProject(activeWorktreeId, resolved.resolvedPath)
          }
        } else {
          setRightSidebarInspectedProject(activeWorktreeId, null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPath((prev) => (prev === inspectedPath ? null : prev))
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeWorktreeId, inspectedPath, inspectedScope, sessionProjects])

  const handleSelectProject = useCallback(
    async (item: RightSidebarProjectItem) => {
      if (!activeWorktreeId) {
        return
      }
      if (item.isPrimary || item.path === primaryRootPath) {
        setRightSidebarInspectedProject(activeWorktreeId, primaryRootPath)
        return
      }
      const existing = findExistingWorktreeScopeForPath(item.path, activeWorktreeId, false)
      if (existing) {
        setRightSidebarInspectedProject(activeWorktreeId, existing.resolvedPath)
        return
      }
      setLoadingPath(item.path)
      try {
        const resolved = await ensureRightSidebarScopeForPath(
          item.path,
          item.displayName,
          activeWorktreeId,
          false
        )
        if (resolved) {
          setRightSidebarInspectedProject(activeWorktreeId, resolved.resolvedPath)
        } else {
          toast.error(`无法加载项目目录：${item.displayName}`)
        }
      } finally {
        setLoadingPath((prev) => (prev === item.path ? null : prev))
      }
    },
    [activeWorktreeId, primaryRootPath]
  )

  const handleSelectAll = useCallback(() => {
    if (activeWorktreeId) {
      setRightSidebarInspectedProject(activeWorktreeId, RIGHT_SIDEBAR_ALL_SESSION_PROJECTS)
    }
  }, [activeWorktreeId])

  const handleOpenAllChanges = useCallback(() => {
    if (activeWorktreeId) {
      setRightSidebarInspectedProject(activeWorktreeId, RIGHT_SIDEBAR_ALL_SESSION_PROJECTS)
    }
    appStoreActions.setRightSidebarTab('source-control')
  }, [activeWorktreeId])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <RightSidebarProjectSwitcher
        mode={mode}
        sessionProjects={sessionProjects}
        inspectedTarget={inspectedTarget}
        loadingPath={loadingPath}
        onSelectProject={(item) => void handleSelectProject(item)}
        onSelectAll={handleSelectAll}
        onOpenAllChanges={handleOpenAllChanges}
      />

      {inspectedScope && !isInspectingAll ? (
        <InspectedWorktreeObserver owner={inspectedScope.owner} enabled={rightSidebarOpen} />
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {mode === 'explorer' ? (
          inspectedScope && activeWorktreeId ? (
            renderExplorer({
              inspectedWorktreeId: inspectedScope.owner.worktreeId,
              placementWorkspaceId: activeWorktreeId
            })
          ) : (
            renderExplorer()
          )
        ) : isInspectingAll && activeWorktreeId ? (
          <RightSidebarAllProjectsSourceControl
            projects={sessionProjects}
            placementWorkspaceId={activeWorktreeId}
            rightSidebarOpen={rightSidebarOpen}
            renderSourceControl={renderSourceControl}
          />
        ) : inspectedScope ? (
          <SourceControlScopeProvider owner={inspectedScope.owner} active={rightSidebarOpen}>
            {renderSourceControl()}
          </SourceControlScopeProvider>
        ) : (
          renderSourceControl()
        )}
      </div>
    </div>
  )
}
