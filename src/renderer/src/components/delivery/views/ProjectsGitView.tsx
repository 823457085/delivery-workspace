import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { GitBranch, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { DeliveryEmpty, DeliveryViewHeader } from '../components/DeliveryPrimitives'
import {
  ProjectGitInspector,
  type GitSnapshotInfo,
  type LocalProjectItem,
  type MergeRequestInfo
} from './ProjectGitInspector'

export function ProjectsGitView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [projects, setProjects] = useState<LocalProjectItem[]>([])
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'dirty' | 'ahead'>('all')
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

  const loadProjects = useCallback(async (forceRefresh = false) => {
    setLoading(true)
    try {
      const url = forceRefresh ? '/api/source/projects?refresh=true' : '/api/source/projects'
      const res = await deliveryGet<{ projects?: LocalProjectItem[] }>(url)
      const list = res.projects ?? []
      setProjects(list)
      setSelectedPath((prev) => prev || list[0]?.path || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取项目列表失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProjects(false)
  }, [loadProjects, liveTick])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((p) => {
      if (filterMode === 'dirty' && p.clean) {
        return false
      }
      if (filterMode === 'ahead' && p.ahead <= 0) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        (p.displayName || '').toLowerCase().includes(q) ||
        (p.folderName || '').toLowerCase().includes(q) ||
        (p.branch || '').toLowerCase().includes(q) ||
        (p.repository || '').toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q)
      )
    })
  }, [filterMode, projects, query])

  const selected = useMemo(
    () => projects.find((p) => p.path === selectedPath) ?? filtered[0] ?? null,
    [filtered, projects, selectedPath]
  )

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
    if (!selected) {
      setSnapshot(null)
      setSelectedFile(null)
      setDiffText('')
      setMrs([])
      return
    }
    setSelectedFile(null)
    setDiffText('')
    setMrs([])
    void loadSnapshot(selected.path)
  }, [selected, loadSnapshot])

  useEffect(() => {
    if (!selected || !selectedFile) {
      setDiffText('')
      return
    }
    let cancelled = false
    setDiffLoading(true)
    const params = new URLSearchParams({
      path: selected.path,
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
  }, [selected, selectedFile])

  const loadMrs = useCallback(async () => {
    if (!selected || !mrRemote) {
      setMrs([])
      setMrError('')
      return
    }
    setMrLoading(true)
    setMrError('')
    try {
      const res = await deliveryMutate<{ requests?: MergeRequestInfo[] }>(
        '/api/projects/git/merge-request/list',
        { body: { path: selected.path, remote: mrRemote, state: mrState }, confirmed: true }
      )
      setMrs(res.requests ?? [])
    } catch (error) {
      setMrs([])
      setMrError(error instanceof Error ? error.message : '读取 Merge Request 失败')
    } finally {
      setMrLoading(false)
    }
  }, [selected, mrRemote, mrState])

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
      const res = await deliveryMutate<{ subject?: string; body?: string; message?: string }>(
        '/api/projects/git/action',
        { body: { path: selected.path, action: 'commit-assist' }, confirmed: true }
      )
      return res.message || [res.subject, res.body].filter(Boolean).join('\n\n') || null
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
        body: { path: selected.path },
        confirmed: true
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `打开 ${tool} 失败`)
    }
  }

  const dirtyCount = projects.filter((p) => !p.clean).length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="本地项目与 Git / MR"
        subtitle={`共发现 ${projects.length} 个本机仓库（${dirtyCount} 个有未提交改动），支持暂存、提交、分支切换、推拉与 MR 管理`}
        onRefresh={() => void loadProjects(true)}
        refreshing={loading}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="flex flex-col gap-2 border-b border-border p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选项目名、分支、路径..."
                className="h-7 pl-8 text-2xs"
              />
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  ['all', `全部 (${projects.length})`],
                  ['dirty', `有改动 (${dirtyCount})`],
                  ['ahead', '领先远端']
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilterMode(id)}
                  className={cn(
                    'rounded-md px-2 py-1 text-3xs font-medium transition-colors',
                    filterMode === id
                      ? 'bg-accent text-accent-foreground'
                      : 'text-muted-foreground hover:bg-accent/50'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {loading && projects.length === 0 ? (
              <DeliveryEmpty loading title="扫描本地 Git 仓库..." />
            ) : filtered.length === 0 ? (
              <DeliveryEmpty title="没有匹配的仓库" />
            ) : (
              filtered.map((proj) => {
                const active = selected?.path === proj.path
                return (
                  <button
                    key={proj.path}
                    type="button"
                    onClick={() => setSelectedPath(proj.path)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors',
                      active ? 'bg-accent' : 'hover:bg-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {proj.displayName || proj.folderName}
                      </span>
                      {!proj.clean ? (
                        <span className="shrink-0 font-mono text-3xs text-amber-500">
                          ±{proj.changed}
                        </span>
                      ) : (
                        <span className="shrink-0 font-mono text-3xs text-emerald-500">clean</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-3xs text-muted-foreground">
                      <GitBranch className="size-3 shrink-0" />
                      <span className="truncate">{proj.branch}</span>
                      {proj.ahead > 0 ? <span>↑{proj.ahead}</span> : null}
                      {proj.behind > 0 ? <span>↓{proj.behind}</span> : null}
                    </div>
                    <p className="truncate font-mono text-3xs text-muted-foreground/75">
                      {proj.folderName}
                    </p>
                  </button>
                )
              })
            )}
          </div>
        </div>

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
          />
        </div>
      </div>
    </div>
  )
}
