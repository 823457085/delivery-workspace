import React, { useCallback, useEffect, useState } from 'react'
import { ArchiveRestore, Loader2, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import { formatWorkspaceDeadline, type WorkspaceTrashItem } from './workspace-removal-helpers'

export function WorkspaceTrashModal({
  onClose,
  onRestored,
  onCountChange
}: {
  onClose: () => void
  onRestored: () => Promise<void> | void
  onCountChange?: (count: number) => void
}): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<WorkspaceTrashItem[]>([])
  const [restoringId, setRestoringId] = useState('')
  const [error, setError] = useState('')

  const loadTrash = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await deliveryGet<{ items?: WorkspaceTrashItem[] }>(
        '/api/projects/workspaces/trash'
      )
      const list = res.items ?? []
      setItems(list)
      onCountChange?.(list.length)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取回收区失败')
    } finally {
      setLoading(false)
    }
  }, [onCountChange])

  useEffect(() => {
    void loadTrash()
  }, [loadTrash])

  const handleRestore = async (item: WorkspaceTrashItem): Promise<void> => {
    setRestoringId(item.id)
    try {
      const res = await deliveryMutate<{
        ok?: boolean
        restoredPath?: string
        kind?: 'workspace' | 'preserved-files'
      }>('/api/projects/workspaces/restore', {
        body: { id: item.id },
        confirmed: true,
        timeoutMs: 60_000
      })
      toast.success(
        res.kind === 'preserved-files'
          ? `已恢复 Worktree 保留文件到：${res.restoredPath || item.originalPath}`
          : `已恢复工作区到：${res.restoredPath || item.originalPath}`
      )
      await loadTrash()
      await onRestored()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '恢复工作区失败')
    } finally {
      setRestoringId('')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[82vh] w-full max-w-[680px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <ArchiveRestore className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">工作区隔离回收区（保留 7 天）</h3>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-2xs"
              disabled={loading || Boolean(restoringId)}
              onClick={() => void loadTrash()}
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <button
              type="button"
              disabled={Boolean(restoringId)}
              onClick={onClose}
              className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              aria-label="关闭回收区"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-4">
          {loading && items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              正在加载隔离回收区...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <Trash2 className="size-6 text-muted-foreground/50" />
              <p className="text-xs font-medium text-foreground">回收区为空</p>
              <p className="max-w-md text-2xs text-muted-foreground">
                通过工作台删除的本地工作区会先移入本机隔离回收区并保留 7 天，随时可在此恢复。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const busy = restoringId === item.id
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-background/60 p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-foreground">
                          {item.name}
                        </span>
                        <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] text-muted-foreground">
                          {item.linked ? 'Git Worktree 保留文件' : '完整工作区'}
                        </span>
                      </div>
                      <p className="break-all font-mono text-3xs text-muted-foreground">
                        原路径：{item.originalPath}
                      </p>
                      <p className="text-3xs text-muted-foreground">
                        删除时间：{formatWorkspaceDeadline(item.deletedAt)} · 过期清理：
                        {formatWorkspaceDeadline(item.expiresAt)}
                      </p>
                      {item.ignoredFiles.length > 0 ? (
                        <p className="truncate text-3xs text-muted-foreground">
                          已保留忽略文件：{item.ignoredFiles.slice(0, 5).join('、')}
                          {item.ignoredFiles.length > 5 ? ` 等 ${item.ignoredFiles.length} 项` : ''}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 gap-1 text-2xs"
                      disabled={Boolean(restoringId) || !item.restorable}
                      onClick={() => void handleRestore(item)}
                    >
                      {busy ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <RotateCcw className="size-3" />
                      )}
                      {busy ? '恢复中...' : '恢复'}
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-border bg-muted/20 px-4 py-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={Boolean(restoringId)}
            onClick={onClose}
          >
            关闭
          </Button>
        </div>
      </div>
    </div>
  )
}
