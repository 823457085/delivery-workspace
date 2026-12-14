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
  const [diffText, setDiffText] = useState('')
  const [mrs, setMrs] = useState<MergeRequestInfo[]>([])
  const [detailTab, setDetailTab] = useState<'overview' | 'diff' | 'mr'>('overview')
  const [detailLoading, setDetailLoading] = useState(false)

  const loadProjects = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ projects?: LocalProjectItem[] }>('/api/source/projects')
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
    void loadProjects()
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

  useEffect(() => {
    if (!selected) {
      setSnapshot(null)
      setDiffText('')
      setMrs([])
      return
    }
    let cancelled = false
    setDetailLoading(true)
    const encoded = encodeURIComponent(selected.path)
    void Promise.allSettled([
      deliveryGet<GitSnapshotInfo>(`/api/projects/git/snapshot?path=${encoded}`),
      deliveryGet<{ diff?: string; text?: string }>(`/api/projects/git/diff?path=${encoded}`),
      deliveryMutate<{ items?: MergeRequestInfo[]; mergeRequests?: MergeRequestInfo[] }>(
        '/api/projects/git/merge-request/list',
        { body: { path: selected.path }, confirmed: false }
      )
    ]).then(([snapRes, diffRes, mrRes]) => {
      if (cancelled) {
        return
      }
      if (snapRes.status === 'fulfilled') {
        setSnapshot(snapRes.value)
      }
      if (diffRes.status === 'fulfilled') {
        const raw = diffRes.value
        setDiffText(typeof raw === 'string' ? raw : raw.diff || raw.text || '')
      } else {
        setDiffText('')
      }
      if (mrRes.status === 'fulfilled') {
        setMrs(mrRes.value.items ?? mrRes.value.mergeRequests ?? [])
      } else {
        setMrs([])
      }
      setDetailLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [selected])

  const dirtyCount = projects.filter((p) => !p.clean).length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="本地项目与 Git / MR"
        subtitle={`共发现 ${projects.length} 个本机仓库（${dirtyCount} 个有未提交改动），一键挂载至隔离 Worktree`}
        onRefresh={() => void loadProjects()}
        refreshing={loading}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[340px] shrink-0 flex-col border-r border-border bg-background">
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

          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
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
            diffText={diffText}
            mrs={mrs}
            detailTab={detailTab}
            detailLoading={detailLoading}
            onDetailTabChange={setDetailTab}
          />
        </div>
      </div>
    </div>
  )
}
