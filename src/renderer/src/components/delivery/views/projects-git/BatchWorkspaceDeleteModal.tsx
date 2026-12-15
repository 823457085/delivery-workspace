import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw, Square, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import type { LocalProjectItem } from '../ProjectGitInspector'
import { BatchWorkspaceDeleteRow, BatchWorkspaceSummaryBar } from './BatchWorkspaceDeleteRow'
import type { WorkspaceRemovalPreview } from './workspace-removal-helpers'
import {
  buildBatchDeletePayload,
  classifyBatchPreview,
  getExecutableBatchEntries,
  runWithConcurrency,
  summarizeBatchEntries,
  type BatchWorkspaceEntry
} from './workspace-batch-removal-helpers'

function toInitialEntries(projects: readonly LocalProjectItem[]): BatchWorkspaceEntry[] {
  return projects.map((proj) => ({
    path: proj.path,
    displayName: proj.displayName || proj.folderName,
    folderName: proj.folderName,
    branch: proj.branch,
    clean: proj.clean,
    changed: proj.changed,
    status: 'scanning',
    included: false,
    preview: null
  }))
}

export function BatchWorkspaceDeleteModal({
  projects,
  onBatchRemoved,
  onClose
}: {
  projects: readonly LocalProjectItem[]
  onBatchRemoved: (removedPaths: string[]) => void
  onClose: () => void
}): React.JSX.Element {
  const [entries, setEntries] = useState<BatchWorkspaceEntry[]>(() => toInitialEntries(projects))
  const [includeDirty, setIncludeDirty] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [runProgress, setRunProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0
  })

  const scanSeqRef = useRef(0)
  const stopDeleteRef = useRef(false)
  const entriesRef = useRef(entries)
  entriesRef.current = entries

  const runScan = useCallback(async (pathsToScan: readonly string[]) => {
    if (pathsToScan.length === 0) {
      return
    }
    const seq = ++scanSeqRef.current
    const scanSet = new Set(pathsToScan)
    setScanning(true)
    setEntries((prev) =>
      prev.map((item) =>
        scanSet.has(item.path) ? { ...item, status: 'scanning', errorMessage: undefined } : item
      )
    )
    try {
      await runWithConcurrency(
        pathsToScan,
        4,
        async (repoPath) => {
          try {
            const preview = await deliveryGet<WorkspaceRemovalPreview>(
              `/api/projects/workspaces?path=${encodeURIComponent(repoPath)}`
            )
            if (seq !== scanSeqRef.current) {
              return
            }
            const next = classifyBatchPreview(preview)
            setEntries((prev) =>
              prev.map((item) =>
                item.path === repoPath
                  ? {
                      ...item,
                      preview,
                      status: next.status,
                      included: next.included,
                      errorMessage: next.errorMessage
                    }
                  : item
              )
            )
          } catch (cause) {
            if (seq !== scanSeqRef.current) {
              return
            }
            const message = cause instanceof Error ? cause.message : '工作区状态校验失败'
            const next = classifyBatchPreview(null, message)
            setEntries((prev) =>
              prev.map((item) =>
                item.path === repoPath
                  ? {
                      ...item,
                      preview: null,
                      status: next.status,
                      included: next.included,
                      errorMessage: next.errorMessage
                    }
                  : item
              )
            )
          }
        },
        () => seq !== scanSeqRef.current
      )
    } finally {
      if (seq === scanSeqRef.current) {
        setScanning(false)
      }
    }
  }, [])

  useEffect(() => {
    const initialPaths = entriesRef.current.map((item) => item.path)
    void runScan(initialPaths)
    return () => {
      scanSeqRef.current += 1
    }
  }, [runScan])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !deleting) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [deleting, onClose])

  const summary = useMemo(
    () => summarizeBatchEntries(entries, includeDirty),
    [entries, includeDirty]
  )

  const handleToggleInclude = (repoPath: string): void => {
    if (deleting || scanning) {
      return
    }
    setEntries((prev) =>
      prev.map((item) => (item.path === repoPath ? { ...item, included: !item.included } : item))
    )
  }

  const handleRescanRemaining = (): void => {
    if (deleting || scanning) {
      return
    }
    const remaining = entriesRef.current
      .filter((item) => item.status !== 'deleted')
      .map((item) => item.path)
    void runScan(remaining)
  }

  const handleStartDelete = async (): Promise<void> => {
    if (deleting || scanning) {
      return
    }
    const targets = getExecutableBatchEntries(entriesRef.current, includeDirty)
    if (targets.length === 0) {
      return
    }
    stopDeleteRef.current = false
    setDeleting(true)
    setRunProgress({ done: 0, total: targets.length })
    const succeededPaths: string[] = []
    let failedCount = 0

    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index]!
      if (stopDeleteRef.current) {
        const remainingSet = new Set(targets.slice(index).map((item) => item.path))
        setEntries((prev) =>
          prev.map((item) =>
            remainingSet.has(item.path)
              ? { ...item, status: 'skipped', errorMessage: '已停止剩余删除' }
              : item
          )
        )
        break
      }
      const payload = buildBatchDeletePayload(target)
      if (!payload) {
        failedCount += 1
        setEntries((prev) =>
          prev.map((item) =>
            item.path === target.path
              ? { ...item, status: 'failed', errorMessage: '删除参数无效，请重新检测后重试' }
              : item
          )
        )
        setRunProgress({ done: index + 1, total: targets.length })
        continue
      }
      setEntries((prev) =>
        prev.map((item) =>
          item.path === target.path
            ? { ...item, status: 'deleting', errorMessage: undefined }
            : item
        )
      )
      try {
        await deliveryMutate<{ path: string; deleted: true }>('/api/projects/workspaces/delete', {
          body: payload,
          confirmed: true,
          timeoutMs: 60_000
        })
        succeededPaths.push(target.path)
        setEntries((prev) =>
          prev.map((item) =>
            item.path === target.path
              ? { ...item, status: 'deleted', included: false, errorMessage: undefined }
              : item
          )
        )
      } catch (cause) {
        failedCount += 1
        const message = cause instanceof Error ? cause.message : '删除工作区失败'
        setEntries((prev) =>
          prev.map((item) =>
            item.path === target.path ? { ...item, status: 'failed', errorMessage: message } : item
          )
        )
      }
      setRunProgress({ done: index + 1, total: targets.length })
    }

    setDeleting(false)
    if (succeededPaths.length > 0) {
      onBatchRemoved(succeededPaths)
    }
    const allEntriesDeleted = entriesRef.current.every(
      (item) => item.status === 'deleted' || succeededPaths.includes(item.path)
    )
    if (
      succeededPaths.length > 0 &&
      failedCount === 0 &&
      !stopDeleteRef.current &&
      allEntriesDeleted
    ) {
      toast.success(`已将 ${succeededPaths.length} 个工作区移入隔离回收区（7 天内可恢复）`)
      onClose()
      return
    }
    if (succeededPaths.length > 0) {
      toast.success(
        `已移入回收区 ${succeededPaths.length} 个${failedCount > 0 ? `，失败 ${failedCount} 个` : ''}`
      )
    } else if (failedCount > 0) {
      toast.error(`批量删除未完成（失败 ${failedCount} 个），请查看详情`)
    }
  }

  const hasRemainingToScan = entries.some((item) => item.status !== 'deleted')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Trash2 className="size-4 text-destructive" />
            <h3 className="text-sm font-semibold text-foreground">
              批量删除本地工作区（共 {summary.total} 个）
            </h3>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            aria-label="关闭批量删除窗口"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
          <BatchWorkspaceSummaryBar
            summary={summary}
            scanning={scanning}
            deleting={deleting}
            runProgress={runProgress}
          />

          {!deleting && summary.dirty > 0 ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs select-none">
              <input
                type="checkbox"
                checked={includeDirty}
                disabled={scanning}
                onChange={(e) => setIncludeDirty(e.target.checked)}
                className="mt-0.5 size-3.5 shrink-0 accent-destructive"
              />
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">
                  同时丢弃未提交改动并删除有改动的工作区（{summary.dirty} 个）
                </p>
                <p className="text-2xs leading-relaxed text-muted-foreground">
                  默认跳过有未提交改动或敏感忽略文件的工作区；勾选后将丢弃未提交变更并移入隔离回收区。
                </p>
              </div>
            </label>
          ) : null}

          <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border">
            {entries.map((entry) => (
              <BatchWorkspaceDeleteRow
                key={entry.path}
                entry={entry}
                includeDirty={includeDirty}
                scanning={scanning}
                deleting={deleting}
                onToggleInclude={handleToggleInclude}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <div>
            {deleting ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-2xs"
                onClick={() => {
                  stopDeleteRef.current = true
                }}
              >
                <Square className="size-3" />
                停止剩余
              </Button>
            ) : hasRemainingToScan ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-2xs"
                disabled={scanning}
                onClick={handleRescanRemaining}
              >
                <RefreshCw className={cn('size-3', scanning && 'animate-spin')} />
                重新检测
              </Button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={deleting} onClick={onClose}>
              {summary.deleted > 0 ? '关闭' : '取消'}
            </Button>
            {!deleting ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="gap-1 text-2xs"
                disabled={scanning || summary.executableCount === 0}
                onClick={() => void handleStartDelete()}
              >
                <Trash2 className="size-3.5" />
                {summary.dirtyExecutableCount > 0
                  ? `批量删除 (${summary.executableCount} 个，含丢弃改动)`
                  : `确认批量删除 (${summary.executableCount} 个)`}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
