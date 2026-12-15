import React, { useMemo, useState } from 'react'
import {
  Folder,
  FolderGit2,
  FolderPlus,
  GitBranch,
  Layers,
  LayoutGrid,
  LoaderCircle,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { useShallow } from '@/store/shallow'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import {
  folderBasename,
  normalizeProjectFsPath,
  refreshDeliveryProjectCatalog,
  resolveDeliveryProjectForPath,
  useDeliveryProjectCatalog
} from '../delivery/lib/delivery-project-catalog'
import { openProjectInOrcaWorkspace, openUnifiedTeamChat } from '../delivery/lib/orca-bridge'
import { ProjectCatalogRow } from './ProjectCatalogRow'
import { setWorkspaceMainSurface } from './t3-thread-state'
import { openUnifiedNewSessionModal } from './unified-new-session-state'

export function LeftSidebarProjectsPane({
  nativeSections
}: {
  nativeSections: React.ReactNode
}): React.JSX.Element {
  const { projects: catalogProjects, loading } = useDeliveryProjectCatalog()
  const { repos, worktreesByRepo, activeWorktreeId } = useAppStore(
    useShallow((s) => ({
      repos: s.repos,
      worktreesByRepo: s.worktreesByRepo,
      activeWorktreeId: s.activeWorktreeId
    }))
  )

  const [query, setQuery] = useState('')
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set())
  const [showAdvancedWorktrees, setShowAdvancedWorktrees] = useState(false)

  const registeredGitRepos = useMemo(
    () =>
      repos
        .filter((repo) => repo.kind !== 'folder')
        .map((repo) => {
          const catalogHit = resolveDeliveryProjectForPath(repo.path, catalogProjects)
          const worktrees = worktreesByRepo[repo.id] ?? []
          const isActive = worktrees.some((wt) => wt.id === activeWorktreeId)
          return {
            repo,
            label: catalogHit?.name || repo.displayName || folderBasename(repo.path),
            branch: worktrees[0]?.branch?.replace(/^refs\/heads\//, '') || '',
            primaryWorktreeId: worktrees[0]?.id ?? null,
            isActive
          }
        }),
    [activeWorktreeId, catalogProjects, repos, worktreesByRepo]
  )

  const filteredRegisteredGitRepos = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return registeredGitRepos
    }
    return registeredGitRepos.filter(
      ({ repo, label, branch }) =>
        label.toLowerCase().includes(q) ||
        branch.toLowerCase().includes(q) ||
        repo.path.toLowerCase().includes(q)
    )
  }, [query, registeredGitRepos])

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return catalogProjects
    }
    return catalogProjects.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.repository.toLowerCase().includes(q) ||
        g.primaryBranch.toLowerCase().includes(q) ||
        g.primaryPath.toLowerCase().includes(q) ||
        g.checkouts.some(
          (c) => c.branch.toLowerCase().includes(q) || c.folderName.toLowerCase().includes(q)
        )
    )
  }, [catalogProjects, query])

  const toggleExpand = (key: string): void => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const handleRemoveWorkspace = async (
    repoId: string,
    hostId?: ExecutionHostId | null
  ): Promise<void> => {
    const effectiveHost = hostId || LOCAL_EXECUTION_HOST_ID
    await useAppStore.getState().removeProject(repoId, {
      hostId: effectiveHost,
      errorFeedback: 'toast'
    })
    const stillPresent = useAppStore
      .getState()
      .repos.some(
        (repo) =>
          repo.id === repoId && (repo.executionHostId || LOCAL_EXECUTION_HOST_ID) === effectiveHost
      )
    if (!stillPresent) {
      toast.success('已从已打开工作区列表中移除（本地代码未受影响）')
    }
  }

  const handleOpenGitInspector = (): void => {
    const state = useAppStore.getState()
    state.setDeliveryModule('projects')
    state.openDeliveryPage('projects')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" data-left-sidebar-projects="">
      <div className="flex shrink-0 items-center gap-1 border-b border-worktree-sidebar-border/60 px-2 py-2">
        <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-worktree-sidebar-border/60 bg-worktree-sidebar-foreground/[0.04] px-2 transition-colors focus-within:border-foreground/25 focus-within:bg-background/60">
          <Search className="size-3.5 shrink-0 text-worktree-sidebar-foreground/45" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索项目名、分支、目录..."
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-worktree-sidebar-foreground/45"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-0.5 text-worktree-sidebar-foreground/50 hover:text-foreground"
              aria-label="清空搜索"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          title="导入其他本地仓库目录"
          onClick={() => void useAppStore.getState().addRepo()}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <FolderPlus className="size-3.5" />
        </button>
        <button
          type="button"
          title="刷新本地项目扫描"
          onClick={() => void refreshDeliveryProjectCatalog(true)}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          {loading ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
        </button>
        <button
          type="button"
          title={showAdvancedWorktrees ? '返回简洁项目列表' : '切换高级 Worktree 管理'}
          onClick={() => setShowAdvancedWorktrees((v) => !v)}
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-md transition-colors',
            showAdvancedWorktrees
              ? 'bg-worktree-sidebar-foreground/12 text-foreground'
              : 'text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground'
          )}
        >
          <Layers className="size-3.5" />
        </button>
      </div>

      {showAdvancedWorktrees ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{nativeSections}</div>
      ) : (
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
          {filteredRegisteredGitRepos.length > 0 ? (
            <div className="mb-3 flex flex-col gap-0.5">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-worktree-sidebar-foreground/45">
                已打开工作区 · {filteredRegisteredGitRepos.length}
              </div>
              {filteredRegisteredGitRepos.map(
                ({ repo, label, branch, primaryWorktreeId, isActive }) => (
                  <div
                    key={repo.id}
                    className={cn(
                      'group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors',
                      isActive
                        ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                        : 'hover:bg-worktree-sidebar-foreground/[0.06]'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center transition-colors',
                        isActive
                          ? 'text-worktree-sidebar-accent-foreground/75'
                          : 'text-worktree-sidebar-foreground/45 group-hover:text-worktree-sidebar-foreground/70'
                      )}
                    >
                      <Folder className="size-3" />
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceMainSurface('orca')
                        useAppStore.getState().setActiveView('terminal')
                        if (primaryWorktreeId) {
                          activateAndRevealWorkspace(primaryWorktreeId, {
                            navigationIntent: 'user-open'
                          })
                        } else {
                          void openProjectInOrcaWorkspace(repo.path, label)
                        }
                      }}
                      title={repo.path}
                      className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
                    >
                      <span className="truncate text-[12.5px] font-medium text-foreground">
                        {label}
                      </span>
                      <span className="flex items-center gap-1 text-[10.5px] text-worktree-sidebar-foreground/55">
                        <GitBranch className="size-2.5 shrink-0 opacity-70" />
                        <span className="truncate font-mono">
                          {branch || folderBasename(repo.path)}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        title="在此项目新建会话"
                        onClick={() =>
                          openUnifiedNewSessionModal({
                            mode: 'chat',
                            projectPath: normalizeProjectFsPath(repo.path),
                            projectName: label
                          })
                        }
                        className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
                      >
                        <MessageSquarePlus className="size-3" />
                      </button>
                      <button
                        type="button"
                        title="用此项目开团队群聊"
                        onClick={() =>
                          openUnifiedTeamChat({
                            createNew: true,
                            workspacePath: normalizeProjectFsPath(repo.path)
                          })
                        }
                        className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/12 hover:text-foreground"
                      >
                        <Users className="size-3" />
                      </button>
                      <button
                        type="button"
                        title="移出工作区列表（不删除本地文件）"
                        onClick={() => void handleRemoveWorkspace(repo.id, repo.executionHostId)}
                        className="flex size-5 items-center justify-center rounded text-worktree-sidebar-foreground/55 hover:bg-worktree-sidebar-foreground/12 hover:text-destructive"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : null}

          <div className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-worktree-sidebar-foreground/45">
              本机全部项目 · {filteredCatalog.length}
            </div>
            {loading && catalogProjects.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" />
                正在读取本机扫描项目...
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-muted-foreground">
                没有匹配的项目，可点右上角图标导入目录或调整扫描根路径
              </div>
            ) : (
              filteredCatalog.map((group) => (
                <ProjectCatalogRow
                  key={group.key}
                  group={group}
                  expanded={expandedKeys.has(group.key)}
                  onToggleExpand={() => toggleExpand(group.key)}
                  onOpenGitInspector={handleOpenGitInspector}
                />
              ))
            )}
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center justify-between border-t border-worktree-sidebar-border/70 px-2 py-1.5">
        <button
          type="button"
          onClick={handleOpenGitInspector}
          className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-worktree-sidebar-foreground/70 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <FolderGit2 className="size-3.5" />
          <span>Git / MR 审查</span>
        </button>
        <button
          type="button"
          onClick={() => useAppStore.getState().openDeliveryPage()}
          className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <LayoutGrid className="size-3.5" />
          <span>交付台</span>
        </button>
      </div>
    </div>
  )
}
