import React from 'react'
import { AlertTriangle, CheckCircle2, GitBranch, Loader2, XCircle } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { BatchWorkspaceEntry, BatchWorkspaceSummary } from './workspace-batch-removal-helpers'

export function BatchWorkspaceSummaryBar({
  summary,
  scanning,
  deleting,
  runProgress
}: {
  summary: BatchWorkspaceSummary
  scanning: boolean
  deleting: boolean
  runProgress: { done: number; total: number }
}): React.JSX.Element {
  const scannedCount = summary.total - summary.scanning
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-2xs">
      {deleting ? (
        <div className="flex items-center gap-2 text-foreground">
          <Loader2 className="size-3.5 animate-spin text-sky-500" />
          <span>
            正在移入隔离回收区（{runProgress.done} / {runProgress.total}）...
          </span>
        </div>
      ) : scanning ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>
            正在校验工作区 Git 状态与占用情况（{scannedCount} / {summary.total}）...
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <span className="text-emerald-600 dark:text-emerald-400">可删除 {summary.ready}</span>
          {summary.dirty > 0 ? (
            <span className="text-amber-600 dark:text-amber-400">有改动 {summary.dirty}</span>
          ) : null}
          {summary.blocked + summary.error > 0 ? (
            <span>不可删 {summary.blocked + summary.error}</span>
          ) : null}
          {summary.deleted > 0 ? (
            <span className="text-emerald-600 dark:text-emerald-400">已完成 {summary.deleted}</span>
          ) : null}
          {summary.failed > 0 ? (
            <span className="text-destructive">失败 {summary.failed}</span>
          ) : null}
        </div>
      )}
      <span className="text-3xs text-muted-foreground">7 天内可从回收区恢复</span>
    </div>
  )
}

function BatchWorkspaceStatusBadge({
  entry,
  includeDirty
}: {
  entry: BatchWorkspaceEntry
  includeDirty: boolean
}): React.JSX.Element {
  switch (entry.status) {
    case 'scanning':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground">
          <Loader2 className="size-2.5 animate-spin" />
          校验中
        </span>
      )
    case 'ready':
      return entry.included ? (
        <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-3xs font-medium text-emerald-600 dark:text-emerald-400">
          可删除
        </span>
      ) : (
        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground">
          已排除
        </span>
      )
    case 'dirty':
      return includeDirty && entry.included ? (
        <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-3xs font-medium text-destructive">
          将丢弃改动
        </span>
      ) : (
        <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-3xs font-medium text-amber-600 dark:text-amber-400">
          有改动·跳过
        </span>
      )
    case 'blocked':
      return (
        <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-3xs font-medium text-amber-600 dark:text-amber-400">
          不可删
        </span>
      )
    case 'error':
      return (
        <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-3xs font-medium text-destructive">
          校验失败
        </span>
      )
    case 'deleting':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-3xs font-medium text-sky-600 dark:text-sky-400">
          <Loader2 className="size-2.5 animate-spin" />
          删除中
        </span>
      )
    case 'deleted':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-3xs font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-2.5" />
          已移入回收区
        </span>
      )
    case 'failed':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-destructive/15 px-1.5 py-0.5 text-3xs font-medium text-destructive">
          <XCircle className="size-2.5" />
          删除失败
        </span>
      )
    case 'skipped':
      return (
        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-3xs text-muted-foreground">
          已停止
        </span>
      )
  }
}

export function BatchWorkspaceDeleteRow({
  entry,
  includeDirty,
  scanning,
  deleting,
  onToggleInclude
}: {
  entry: BatchWorkspaceEntry
  includeDirty: boolean
  scanning: boolean
  deleting: boolean
  onToggleInclude: (repoPath: string) => void
}): React.JSX.Element {
  const toggleable =
    !deleting &&
    !scanning &&
    (entry.status === 'ready' || (includeDirty && entry.status === 'dirty'))
  const checked =
    entry.included && (entry.status === 'ready' || (includeDirty && entry.status === 'dirty'))
  const ignoredCount = entry.preview?.ignoredFiles?.length ?? 0
  const sensitiveCount = entry.preview?.sensitiveIgnoredFiles?.length ?? 0
  const detailReason = entry.errorMessage || entry.preview?.reason

  return (
    <div
      className={cn(
        'flex items-start gap-2.5 px-3 py-2.5 transition-colors',
        entry.status === 'deleted' && 'bg-emerald-500/5 opacity-75',
        entry.status === 'failed' && 'bg-destructive/5',
        entry.status === 'deleting' && 'bg-sky-500/5'
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={!toggleable}
        onChange={() => onToggleInclude(entry.path)}
        aria-label={`选择删除 ${entry.folderName}`}
        className="mt-1 size-3.5 shrink-0 accent-destructive disabled:opacity-40"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-xs font-medium text-foreground">
              {entry.displayName}
            </span>
            <span className="truncate font-mono text-3xs text-muted-foreground">
              {entry.folderName}
            </span>
          </div>
          <BatchWorkspaceStatusBadge entry={entry} includeDirty={includeDirty} />
        </div>
        <div className="flex items-center gap-1.5 font-mono text-3xs text-muted-foreground">
          <GitBranch className="size-2.5 shrink-0" />
          <span className="truncate">{entry.branch}</span>
        </div>
        {detailReason && entry.status !== 'deleted' ? (
          <p
            className={cn(
              'flex items-start gap-1 text-3xs leading-relaxed',
              entry.status === 'failed' || entry.status === 'error'
                ? 'text-destructive'
                : 'text-amber-600 dark:text-amber-400'
            )}
          >
            <AlertTriangle className="mt-0.5 size-3 shrink-0" />
            <span>{detailReason}</span>
          </p>
        ) : null}
        {ignoredCount > 0 && (entry.status === 'ready' || entry.status === 'dirty') ? (
          <p className="text-3xs text-muted-foreground">
            含 {ignoredCount} 个被 Git 忽略的本地文件
            {sensitiveCount > 0 ? `（含 ${sensitiveCount} 个敏感配置）` : ''}
          </p>
        ) : null}
      </div>
    </div>
  )
}
