import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArchiveRestore } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { refreshDeliveryProjectCatalog } from '../lib/delivery-project-catalog'
import { DeliveryViewHeader } from '../components/DeliveryPrimitives'
import {
  ProjectGitInspector,
  type GitSnapshotInfo,
  type LocalProjectItem,
  type MergeRequestInfo
} from './ProjectGitInspector'
import {
  ProjectRepoListSidebar,
  type ProjectRepoFilterMode
} from './projects-git/ProjectRepoListSidebar'
import { BatchWorkspaceDeleteModal } from './projects-git/BatchWorkspaceDeleteModal'
import {
  filterLocalProjects,
  requestProjectCommitAssist
} from './projects-git/projects-git-helpers'
import { WorkspaceTrashModal } from './projects-git/WorkspaceTrashModal'
import {
  pickNextProjectPathAfterBatchRemoval,
  pruneSelectedPaths
} from './projects-git/workspace-batch-removal-helpers'
import type { WorkspaceTrashItem } from './projects-git/workspace-removal-helpers'

export function ProjectsGitView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<LocalProjectItem[]>([])
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<ProjectRepoFilterMode>('all')
  const [selectedPath, setSelectedPath] = useState('')
  const [snapshot, setSnapshot] = useState<GitSnapshotInfo | null>(null)
  const [selectedFile, setSelectedFile] = useState<{ path: string; staged: boolean } | null>(null)
  const [diffText, setDiffText] = useState('')
  const [diffLoading, setDiffLoading] = useState(false)
  const [mrs, setMrs] = useState<MergeRequestInfo[]>([])
  const [mrRemote, setMrRemote] = useState('')
  const [mrState, setMrState] = useState<'opened' | 'merged' | 'closed'>('opened')
  const [mrLoading, setMrLoading] = useState(false)
  const [mrError, setMrError] = useState('')
  const [detailTab, setDetailTab] = useState<'overview' | 'diff' | 'mr'>('overview')
  const [busyAction, setBusyAction] = useState('')
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashCount, setTrashCount] = useState(0)
  const [batchMode, setBatchMode] = useState(false)
  const [checkedPaths, setCheckedPaths] = useState<string[]>([])
  const [batchDeleteTargets, setBatchDeleteTargets] = useState<LocalProjectItem[] | null>(null)
  const projectsRef = useRef<LocalProjectItem[]>([])
  projectsRef.current = projects
  const selectedPathRef = useRef('')
  const checkedPathsRef = useRef<string[]>([])
  checkedPathsRef.current = checkedPaths

  const loadTrashCount = useCallback(async () => {
    try {
      const res = await deliveryGet<{ items?: WorkspaceTrashItem[] }>(
        '/api/projects/workspaces/trash'
      )
      setTrashCount(res.items?.length ?? 0)
    } catch {
      // Optional badge count; detailed errors surface inside the trash modal.
    }
  }, [])

  const loadProjects = useCallback(async (forceRefresh = false) => {
    setLoading(true)
    try {
      const url = forceRefresh ? '/api/source/projects?refresh=true' : '/api/source/projects'
      const res = await deliveryGet<{ projects?: LocalProjectItem[] }>(url)
      const list = res.projects ?? []
      setProjects(list)
      const validPaths = new Set(list.map((item) => item.path))
      setCheckedPaths((prev) =>
        prev.some((item) => !validPaths.has(item)) ? pruneSelectedPaths(prev, validPaths) : prev
      )
      setSelectedPath((prev) =>
        prev && list.some((item) => item.path === prev) ? prev : list[0]?.path || ''
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取项目列表失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProjects(false)
    void loadTrashCount()
  }, [loadProjects, loadTrashCount, liveTick])

  const filtered = useMemo(
    () => filterLocalProjects(projects, query, filterMode),
    [filterMode, projects, query]
  )

  const selected = useMemo(
    () => projects.find((p) => p.path === selectedPath) ?? filtered[0] ?? null,
    [filtered, projects, selectedPath]
  )
  const selectedRepoPath = selected?.path ?? ''
  selectedPathRef.current = selectedRepoPath

  const loadSnapshot = useCallback(async (repoPath: string) => {
    try {
      const snap = await deliveryGet<GitSnapshotInfo>(
        `/api/projects/git/snapshot?path=${encodeURIComponent(repoPath)}`
      )
      setSnapshot(snap)
      const firstFile = snap.files?.[0]
      setSelectedFile((prev) => {
        if (prev && snap.files?.some((f) => f.path === prev.path)) {
          return prev
        }
        return firstFile
          ? { path: firstFile.path, staged: Boolean(firstFile.staged && !firstFile.unstaged) }
          : null
      })
      const firstRemote = snap.remotes?.[0]?.name || ''
      setMrRemote((prev) =>
        prev && snap.remotes?.some((r) => r.name === prev) ? prev : firstRemote
      )
      return snap
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Git 状态快照失败')
      setSnapshot(null)
      return null
    }
  }, [])

  useEffect(() => {
    if (!selectedRepoPath) {
      setSnapshot(null)
      setSelectedFile(null)
      setDiffText('')
      setMrs([])
      return
    }
    setSelectedFile(null)
    setDiffText('')
    setMrs([])
    void loadSnapshot(selectedRepoPath)
  }, [selectedRepoPath, loadSnapshot])

  useEffect(() => {
    if (!selectedRepoPath || !selectedFile) {
      setDiffText('')
      return
    }
    let cancelled = false
    setDiffLoading(true)
    const params = new URLSearchParams({
      path: selectedRepoPath,
      file: selectedFile.path,
      staged: String(selectedFile.staged)
    })
    void deliveryGet<{ patch?: string }>(`/api/projects/git/diff?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setDiffText(res.patch || '')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDiffText('')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDiffLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedRepoPath, selectedFile])

  const loadMrs = useCallback(async () => {
    if (!selectedRepoPath || !mrRemote) {
      setMrs([])
      setMrError('')
      return
    }
    setMrLoading(true)
    setMrError('')
    try {
      const res = await deliveryMutate<{ requests?: MergeRequestInfo[] }>(
        '/api/projects/git/merge-request/list',
        { body: { path: selectedRepoPath, remote: mrRemote, state: mrState }, confirmed: true }
      )
      setMrs(res.requests ?? [])
    } catch (error) {
      setMrs([])
      setMrError(error instanceof Error ? error.message : '读取 Merge Request 失败')
    } finally {
      setMrLoading(false)
    }
  }, [selectedRepoPath, mrRemote, mrState])

  useEffect(() => {
    void loadMrs()
  }, [loadMrs])

  const runGitAction = async (
    action: string,
    extra: Record<string, unknown> = {}
  ): Promise<boolean> => {
    if (!selected) {
      return false
    }
    setBusyAction(action)
    try {
      const res = await deliveryMutate<{ snapshot?: GitSnapshotInfo; message?: string }>(
        '/api/projects/git/action',
        {
          body: {
            path: selected.path,
            revision: snapshot?.revision,
            action,
            ...extra
          },
          confirmed: true
        }
      )
      if (res.snapshot) {
        setSnapshot(res.snapshot)
      } else {
        await loadSnapshot(selected.path)
      }
      await loadProjects(true)
      toast.success(res.message || `Git ${action} 已完成`)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Git ${action} 失败`)
      return false
    } finally {
      setBusyAction('')
    }
  }

  const handleCommitAssist = async (): Promise<string | null> => {
    if (!selected) {
      return null
    }
    setBusyAction('commit-assist')
    try {
      return await requestProjectCommitAssist(selected.path)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'AI 生成提交说明失败')
      return null
    } finally {
      setBusyAction('')
    }
  }

  const handleOpenExternalTool = async (tool: 'cursor' | 'terminal'): Promise<void> => {
    if (!selected) {
      return
    }
    try {
      await deliveryMutate(`/api/workspace/${tool}`, {
        body: { workspacePath: selected.path },
        confirmed: true
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `打开 ${tool} 失败`)
    }
  }

  const handleWorkspacesRemoved = useCallback(
    (removedPaths: string[]) => {
      if (removedPaths.length === 0) {
        return
      }
      const removedSet = new Set(removedPaths)
      const nextPath = pickNextProjectPathAfterBatchRemoval(
        projectsRef.current,
        removedPaths,
        selectedPathRef.current
      )
      setProjects((prev) => prev.filter((item) => !removedSet.has(item.path)))
      const nextChecked = checkedPathsRef.current.filter((item) => !removedSet.has(item))
      checkedPathsRef.current = nextChecked
      setCheckedPaths(nextChecked)
      if (removedSet.has(selectedPathRef.current)) {
        setSelectedPath(nextPath)
        setSnapshot(null)
        setSelectedFile(null)
        setDiffText('')
        setMrs([])
      }
      void loadProjects(true)
      void loadTrashCount()
      void refreshDeliveryProjectCatalog(true)
    },
    [loadProjects, loadTrashCount]
  )

  const handleToggleBatchMode = useCallback(() => {
    setBatchMode((prev) => {
      if (prev) {
        setCheckedPaths([])
      }
      return !prev
    })
  }, [])

  const handleOpenBatchDelete = useCallback(() => {
    const checkedSet = new Set(checkedPathsRef.current)
    const targets = projectsRef.current.filter((item) => checkedSet.has(item.path))
    if (targets.length > 0) {
      setBatchDeleteTargets(targets)
    }
  }, [])

  const dirtyCount = projects.filter((p) => !p.clean).length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="本地项目与 Git / MR"
        subtitle={`共发现 ${projects.length} 个本机仓库（${dirtyCount} 个有未提交改动），支持暂存、提交、分支切换、推拉、MR 与工作区清理`}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-2xs text-muted-foreground hover:text-foreground"
            onClick={() => setTrashOpen(true)}
          >
            <ArchiveRestore className="size-3.5" />
            回收区{trashCount > 0 ? ` (${trashCount})` : ''}
          </Button>
        }
        onRefresh={() => {
          void loadProjects(true)
          void loadTrashCount()
        }}
        refreshing={loading}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ProjectRepoListSidebar
          projects={projects}
          filtered={filtered}
          dirtyCount={dirtyCount}
          loading={loading}
          query={query}
          filterMode={filterMode}
          selectedPath={selected?.path ?? ''}
          batchMode={batchMode}
          checkedPaths={checkedPaths}
          onQueryChange={setQuery}
          onFilterModeChange={setFilterMode}
          onSelectPath={setSelectedPath}
          onToggleBatchMode={handleToggleBatchMode}
          onCheckedPathsChange={setCheckedPaths}
          onOpenBatchDelete={handleOpenBatchDelete}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <ProjectGitInspector
            selected={selected}
            snapshot={snapshot}
            selectedFile={selectedFile}
            diffText={diffText}
            diffLoading={diffLoading}
            mrs={mrs}
            mrRemote={mrRemote}
            mrState={mrState}
            mrLoading={mrLoading}
            mrError={mrError}
            detailTab={detailTab}
            busyAction={busyAction}
            onDetailTabChange={setDetailTab}
            onSelectFile={setSelectedFile}
            onChangeMrRemote={setMrRemote}
            onChangeMrState={setMrState}
            onRefreshMrs={() => void loadMrs()}
            onRunGitAction={runGitAction}
            onCommitAssist={handleCommitAssist}
            onOpenExternalTool={(tool) => void handleOpenExternalTool(tool)}
            onWorkspaceRemoved={(removedPath) => handleWorkspacesRemoved([removedPath])}
            onTrashChanged={() => void loadTrashCount()}
          />
        </div>
      </div>

      {batchDeleteTargets ? (
        <BatchWorkspaceDeleteModal
          projects={batchDeleteTargets}
          onBatchRemoved={handleWorkspacesRemoved}
          onClose={() => {
            setBatchDeleteTargets(null)
            if (checkedPathsRef.current.length === 0) {
              setBatchMode(false)
            }
          }}
        />
      ) : null}

      {trashOpen ? (
        <WorkspaceTrashModal
          onClose={() => setTrashOpen(false)}
          onCountChange={setTrashCount}
          onRestored={async () => {
            await loadProjects(true)
            await refreshDeliveryProjectCatalog(true)
          }}
        />
      ) : null}
    </div>
  )
}
