import React, { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { OverlayActivityOwner } from '@/components/ui/use-overlay-focus-scope'
import { useSourceControlWatchConsumer } from '@/components/editor/external-changes/watching/source-control-watch-consumers'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { getWorktreeGitIdentityDisplay } from '../../../../../shared/worktree/row-display/git-identity-display'
import { attachedWorktreeOwnerKey } from '../folder-workspaces/folder-workspace-attached-worktrees'
import {
  FOLDER_WORKTREE_CARD_CLASS,
  FolderWorktreeSectionHeader
} from '../folder-workspaces/folder-worktree-section-header'
import { SourceControlHeaderActionsSlot } from '../source-control/panel/header-actions-slot'
import { SourceControlHeaderOverflowMenu } from '../source-control/panel/header-overflow-menu'
import {
  SourceControlScopeProvider,
  type SourceControlScope
} from '../source-control/panel/worktree-scope'
import { useWorktreeGitStatusObservation } from '../source-control/sync/use-worktree-git-status-observation'
import { sourceControlFileWatchRuntimeEnvironmentId } from '../source-control/sync/worktree-git-owner-target'
import type { RightSidebarProjectItem } from './right-sidebar-multi-project-resolver'
import {
  ensureRightSidebarScopeForPath,
  findExistingWorktreeScopeForPath,
  type ResolvedRightSidebarScope
} from './right-sidebar-multi-project-store'

const EMPTY_ENTRIES: readonly unknown[] = []

const ProjectSourceControlCard = memo(function ProjectSourceControlCard({
  owner,
  enabled,
  renderSourceControl
}: {
  owner: SourceControlScope
  enabled: boolean
  renderSourceControl: () => React.ReactNode
}): React.JSX.Element {
  const id = owner.worktreeId
  const entries = useAppStore((state) => state.gitStatusByWorktree[id] ?? EMPTY_ENTRIES)
  const statusKnown = useAppStore((state) => Object.hasOwn(state.gitStatusByWorktree, id))
  const remote = useAppStore((state) => state.remoteStatusesByWorktree[id])
  const error = useAppStore((state) => state.gitStatusReadErrorByWorktree[id])
  const huge = useAppStore((state) => state.gitStatusHugeByWorktree[id])
  const [expanded, setExpanded] = useState(true)

  useWorktreeGitStatusObservation(owner, { enabled })

  const watchRuntimeEnvironmentId = useAppStore((state) =>
    sourceControlFileWatchRuntimeEnvironmentId(state, owner)
  )
  useSourceControlWatchConsumer(
    `multi-project:${attachedWorktreeOwnerKey(owner)}`,
    enabled && !huge && !isFolderRepo(owner.repo) && watchRuntimeEnvironmentId !== undefined
      ? {
          worktreeId: id,
          worktreePath: owner.worktree.path,
          connectionId: owner.repo.connectionId ?? undefined,
          runtimeEnvironmentId: watchRuntimeEnvironmentId
        }
      : null
  )

  const [openOverlays, setOpenOverlays] = useState(() => new Set<HTMLElement>())
  const onOverlayActivity = useCallback((overlay: HTMLElement, open: boolean) => {
    setOpenOverlays((current) => {
      if (current.has(overlay) === open) {
        return current
      }
      const next = new Set(current)
      if (open) {
        next.add(overlay)
      } else {
        next.delete(overlay)
      }
      return next
    })
  }, [])

  const bodyShown = expanded && (statusKnown || error !== undefined || isFolderRepo(owner.repo))
  const bodyActive = (enabled && bodyShown) || openOverlays.size > 0
  const panel = useMemo(() => renderSourceControl(), [renderSourceControl])
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null)
  const identity = getWorktreeGitIdentityDisplay(owner.worktree)

  return (
    <section className={FOLDER_WORKTREE_CARD_CLASS} data-source-control-worktree={id}>
      <FolderWorktreeSectionHeader
        repoName={owner.repo.displayName}
        worktreeName={owner.worktree.displayName}
        branch={
          identity?.kind === 'detached'
            ? identity.sourceControlLabel
            : (identity?.branchName ?? owner.worktree.branch)
        }
        ahead={remote?.ahead}
        behind={remote?.behind}
        changeCount={entries.length}
        expanded={expanded}
        showBranchInHeader={!bodyShown || isFolderRepo(owner.repo)}
        actions={
          expanded && (!bodyShown || isFolderRepo(owner.repo)) ? (
            <SourceControlHeaderOverflowMenu worktree={owner.worktree} />
          ) : null
        }
        onToggle={() => setExpanded((value) => !value)}
        onOpen={() => {
          activateAndRevealWorktree(id, {
            navigationIntent: 'user-open',
            executionHostId: owner.executionHostId,
            clearSidebarFilters: false
          })
        }}
        actionsSlotRef={setActionsSlot}
      />
      {expanded && !bodyShown ? (
        <div className="space-y-2 p-3" aria-busy="true">
          <div className="h-2 w-3/4 rounded bg-muted" />
          <div className="h-2 w-1/2 rounded bg-muted" />
        </div>
      ) : null}
      {bodyShown ? (
        <OverlayActivityOwner.Provider value={onOverlayActivity}>
          <SourceControlHeaderActionsSlot.Provider value={actionsSlot}>
            <SourceControlScopeProvider owner={owner} active={bodyActive}>
              {panel}
            </SourceControlScopeProvider>
          </SourceControlHeaderActionsSlot.Provider>
        </OverlayActivityOwner.Provider>
      ) : null}
    </section>
  )
})

function PendingProjectCard({
  item,
  placementWorkspaceId,
  enabled,
  renderSourceControl
}: {
  item: RightSidebarProjectItem
  placementWorkspaceId: string
  enabled: boolean
  renderSourceControl: () => React.ReactNode
}): React.JSX.Element {
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const repos = useAppStore((s) => s.repos)
  const [resolved, setResolved] = useState<ResolvedRightSidebarScope | null>(() =>
    findExistingWorktreeScopeForPath(item.path, placementWorkspaceId, true)
  )
  const [failed, setFailed] = useState(false)

  const liveScope = useMemo(
    () => findExistingWorktreeScopeForPath(item.path, placementWorkspaceId, true),
    // Re-read whenever worktrees/repos update so live worktree identity changes stay fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item.path, placementWorkspaceId, repos, worktreesByRepo]
  )

  useEffect(() => {
    if (liveScope) {
      setResolved(liveScope)
      setFailed(false)
      return
    }
    let cancelled = false
    void ensureRightSidebarScopeForPath(item.path, item.displayName, placementWorkspaceId, true)
      .then((next) => {
        if (cancelled) {
          return
        }
        if (next) {
          setResolved(next)
          setFailed(false)
        } else {
          setFailed(true)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [item.displayName, item.path, liveScope, placementWorkspaceId])

  const effective = liveScope ?? resolved
  if (effective) {
    return (
      <ProjectSourceControlCard
        owner={effective.owner}
        enabled={enabled}
        renderSourceControl={renderSourceControl}
      />
    )
  }

  return (
    <section className={`${FOLDER_WORKTREE_CARD_CLASS} px-3 py-2 text-xs text-muted-foreground`}>
      <div className="flex items-center gap-2">
        {failed ? null : <Loader2 className="size-3.5 shrink-0 animate-spin" />}
        <span className="truncate font-medium text-foreground">{item.displayName}</span>
      </div>
      <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
        {failed ? `无法加载仓库：${item.path}` : item.path}
      </div>
    </section>
  )
}

export function RightSidebarAllProjectsSourceControl({
  projects,
  placementWorkspaceId,
  rightSidebarOpen,
  renderSourceControl
}: {
  projects: readonly RightSidebarProjectItem[]
  placementWorkspaceId: string
  rightSidebarOpen: boolean
  renderSourceControl: () => React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 scrollbar-sleek">
      {projects.map((project) => (
        <PendingProjectCard
          key={project.path}
          item={project}
          placementWorkspaceId={placementWorkspaceId}
          enabled={rightSidebarOpen}
          renderSourceControl={renderSourceControl}
        />
      ))}
    </div>
  )
}
