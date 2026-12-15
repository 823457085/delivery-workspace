import React, { useEffect, useMemo, useRef } from 'react'
import { Check, CheckSquare, GitBranch, Search, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { DeliveryEmpty } from '../../components/DeliveryPrimitives'
import type { LocalProjectItem } from '../ProjectGitInspector'
import {
  togglePathSelection,
  toggleRangeSelection,
  toggleSelectAllVisible,
  toggleSelectCleanVisible
} from './workspace-batch-removal-helpers'

export type ProjectRepoFilterMode = 'all' | 'dirty' | 'ahead'

export function ProjectRepoListSidebar({
  projects,
  filtered,
  dirtyCount,
  loading,
  query,
  filterMode,
  selectedPath,
  batchMode,
  checkedPaths,
  onQueryChange,
  onFilterModeChange,
  onSelectPath,
  onToggleBatchMode,
  onCheckedPathsChange,
  onOpenBatchDelete
}: {
  projects: LocalProjectItem[]
  filtered: LocalProjectItem[]
  dirtyCount: number
  loading: boolean
  query: string
  filterMode: ProjectRepoFilterMode
  selectedPath: string
  batchMode: boolean
  checkedPaths: readonly string[]
  onQueryChange: (value: string) => void
  onFilterModeChange: (mode: ProjectRepoFilterMode) => void
  onSelectPath: (path: string) => void
  onToggleBatchMode: () => void
  onCheckedPathsChange: (paths: string[]) => void
  onOpenBatchDelete: () => void
}): React.JSX.Element {
  const lastToggledPathRef = useRef<string | null>(null)

  useEffect(() => {
    if (!batchMode) {
      lastToggledPathRef.current = null
    }
  }, [batchMode])

  const checkedSet = useMemo(() => new Set(checkedPaths), [checkedPaths])
  const visiblePaths = useMemo(() => filtered.map((item) => item.path), [filtered])
  const allVisibleSelected =
    visiblePaths.length > 0 && visiblePaths.every((item) => checkedSet.has(item))
  const cleanVisibleCount = useMemo(() => filtered.filter((item) => item.clean).length, [filtered])

  const handleRowClick = (event: React.MouseEvent<HTMLButtonElement>, repoPath: string): void => {
    if (!batchMode) {
      onSelectPath(repoPath)
      return
    }
    const next = event.shiftKey
      ? toggleRangeSelection(checkedPaths, visiblePaths, lastToggledPathRef.current, repoPath)
      : togglePathSelection(checkedPaths, repoPath)
    lastToggledPathRef.current = repoPath
    onCheckedPathsChange(next)
    onSelectPath(repoPath)
  }

  return (
    <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
      <div className="flex flex-col gap-2 border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="筛选项目名、分支、路径..."
            className="h-7 pl-8 text-2xs md:text-2xs"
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
              onClick={() => onFilterModeChange(id)}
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
          <button
            type="button"
            disabled={projects.length === 0}
            onClick={onToggleBatchMode}
            title={batchMode ? '退出多选模式' : '开启多选模式以批量删除工作区'}
            className={cn(
              'ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-3xs font-medium transition-colors disabled:opacity-40',
              batchMode
                ? 'bg-destructive/15 text-destructive hover:bg-destructive/20'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            )}
          >
            {batchMode ? <X className="size-3" /> : <CheckSquare className="size-3" />}
            {batchMode ? '取消' : '多选'}
          </button>
        </div>

        {batchMode ? (
          <div className="flex items-center justify-between gap-1.5 border-t border-border/60 pt-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={visiblePaths.length === 0}
                onClick={() =>
                  onCheckedPathsChange(toggleSelectAllVisible(checkedPaths, visiblePaths))
                }
                className="rounded border border-border px-1.5 py-0.5 text-3xs text-foreground transition-colors hover:bg-accent disabled:opacity-40"
              >
                {allVisibleSelected ? '取消全选' : `全选当前 (${visiblePaths.length})`}
              </button>
              <button
                type="button"
                disabled={cleanVisibleCount === 0}
                onClick={() =>
                  onCheckedPathsChange(toggleSelectCleanVisible(checkedPaths, filtered))
                }
                className="rounded border border-border px-1.5 py-0.5 text-3xs text-emerald-600 transition-colors hover:bg-emerald-500/10 disabled:opacity-40 dark:text-emerald-400"
              >
                仅选干净 ({cleanVisibleCount})
              </button>
            </div>
            <span className="text-[10px] text-muted-foreground/75">Shift 连续多选</span>
          </div>
        ) : null}
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
        {loading && projects.length === 0 ? (
          <DeliveryEmpty loading title="扫描本地 Git 仓库..." />
        ) : filtered.length === 0 ? (
          <DeliveryEmpty title="没有匹配的仓库" />
        ) : (
          filtered.map((proj) => {
            const active = selectedPath === proj.path
            const checked = batchMode && checkedSet.has(proj.path)
            return (
              <button
                key={proj.path}
                type="button"
                role={batchMode ? 'checkbox' : undefined}
                aria-checked={batchMode ? checked : undefined}
                onClick={(event) => handleRowClick(event, proj.path)}
                className={cn(
                  'flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors',
                  batchMode && 'select-none',
                  checked
                    ? 'bg-destructive/10 hover:bg-destructive/15'
                    : active
                      ? 'bg-accent'
                      : 'hover:bg-accent/40',
                  batchMode && active && 'shadow-[inset_2px_0_0_var(--primary)]'
                )}
              >
                {batchMode ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                      checked
                        ? 'border-destructive bg-destructive text-destructive-foreground'
                        : 'border-muted-foreground/45 bg-background/60'
                    )}
                  >
                    {checked ? <Check className="size-3 stroke-[2.5]" /> : null}
                  </span>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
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
                </div>
              </button>
            )
          })
        )}
      </div>

      {batchMode ? (
        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/25 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-2xs">
            <span className="font-medium text-foreground">已选 {checkedPaths.length} 个</span>
            {checkedPaths.length > 0 ? (
              <button
                type="button"
                onClick={() => onCheckedPathsChange([])}
                className="text-3xs text-muted-foreground transition-colors hover:text-foreground"
              >
                清空
              </button>
            ) : null}
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            disabled={checkedPaths.length === 0}
            onClick={onOpenBatchDelete}
          >
            <Trash2 className="size-3.5" />
            批量删除{checkedPaths.length > 0 ? ` (${checkedPaths.length})` : ''}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
