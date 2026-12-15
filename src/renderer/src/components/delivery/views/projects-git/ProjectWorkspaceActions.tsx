import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import { WorkspaceDeleteModal, WorkspaceScheduleModal } from './ProjectWorkspaceActionsModals'
import {
  buildDeleteWorkspacePayload,
  buildScheduleWorkspacePayload,
  formatWorkspaceDeadline,
  getWorkspaceFolderName,
  toDateTimeLocalValue,
  type WorkspaceRemovalPreview
} from './workspace-removal-helpers'

function defaultScheduleDateTimeValue(): string {
  const next = new Date(Date.now() + 24 * 60 * 60 * 1000)
  next.setSeconds(0, 0)
  return toDateTimeLocalValue(next)
}

export function ProjectWorkspaceActions({
  repoPath,
  snapshotRevision,
  disabled,
  onRemoved,
  onTrashChanged
}: {
  repoPath: string
  snapshotRevision?: string
  disabled?: boolean
  onRemoved: (removedPath: string) => void
  onTrashChanged?: () => void
}): React.JSX.Element {
  const [preview, setPreview] = useState<WorkspaceRemovalPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [deleteAtLocal, setDeleteAtLocal] = useState(defaultScheduleDateTimeValue)
  const [submitting, setSubmitting] = useState<'' | 'delete' | 'schedule' | 'cancel'>('')

  const requestSeqRef = useRef(0)
  const notifiedRemovedRef = useRef<Set<string>>(new Set())
  const modalOpenRef = useRef(false)
  modalOpenRef.current = deleteOpen || scheduleOpen || Boolean(submitting)

  const notifyRemoved = useCallback(
    (removedPath: string) => {
      if (notifiedRemovedRef.current.has(removedPath)) {
        return
      }
      notifiedRemovedRef.current.add(removedPath)
      onRemoved(removedPath)
    },
    [onRemoved]
  )

  const loadPreview = useCallback(
    async (background = false) => {
      if (!repoPath) {
        return
      }
      const seq = ++requestSeqRef.current
      if (!background) {
        setLoading(true)
        setPreviewError('')
      }
      try {
        const data = await deliveryGet<WorkspaceRemovalPreview>(
          `/api/projects/workspaces?path=${encodeURIComponent(repoPath)}`
        )
        if (seq !== requestSeqRef.current) {
          return
        }
        if (background && modalOpenRef.current) {
          return
        }
        setPreview(data)
        setPreviewError('')
        if (data.rule && data.rule.status !== 'deleted') {
          const parsed = new Date(data.rule.deleteAt)
          if (Number.isFinite(parsed.getTime())) {
            setDeleteAtLocal(toDateTimeLocalValue(parsed))
          }
        }
        if (data.rule?.status === 'deleted') {
          notifyRemoved(repoPath)
        } else {
          notifiedRemovedRef.current.delete(repoPath)
        }
      } catch (cause) {
        if (seq !== requestSeqRef.current) {
          return
        }
        if (!background) {
          setPreview(null)
          setPreviewError(cause instanceof Error ? cause.message : '工作区删除状态读取失败')
        }
      } finally {
        if (seq === requestSeqRef.current && !background) {
          setLoading(false)
        }
      }
    },
    [notifyRemoved, repoPath]
  )

  useEffect(() => {
    if (!repoPath) {
      return
    }
    void loadPreview(false)
  }, [loadPreview, repoPath, snapshotRevision])

  const activeRule = preview?.rule && preview.rule.status !== 'deleted' ? preview.rule : null
  const hasActiveRule = Boolean(activeRule)

  useEffect(() => {
    if (!repoPath || !hasActiveRule) {
      return
    }
    const timer = window.setInterval(() => {
      if (!modalOpenRef.current && !disabled) {
        void loadPreview(true)
      }
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [disabled, hasActiveRule, loadPreview, repoPath])

  const folderName = getWorkspaceFolderName(preview?.path || repoPath)
  const deletable = Boolean(preview?.eligible || preview?.requiresDiscardChanges)
  const deletePayload = preview ? buildDeleteWorkspacePayload(preview, confirmName) : null
  const schedulePayload = preview
    ? buildScheduleWorkspacePayload(preview, deleteAtLocal, confirmName)
    : null

  const openDeleteDialog = (): void => {
    setConfirmName('')
    setDeleteOpen(true)
    void loadPreview(false)
  }

  const openScheduleDialog = (): void => {
    setConfirmName('')
    if (activeRule) {
      const parsed = new Date(activeRule.deleteAt)
      if (Number.isFinite(parsed.getTime())) {
        setDeleteAtLocal(toDateTimeLocalValue(parsed))
      }
    } else {
      setDeleteAtLocal(defaultScheduleDateTimeValue())
    }
    setScheduleOpen(true)
    void loadPreview(false)
  }

  const handleDelete = async (): Promise<void> => {
    if (!deletePayload || submitting) {
      return
    }
    setSubmitting('delete')
    try {
      await deliveryMutate<{ path: string; deleted: true }>('/api/projects/workspaces/delete', {
        body: deletePayload,
        confirmed: true,
        timeoutMs: 60_000
      })
      toast.success(`工作区「${folderName}」已移入隔离回收区（7 天内可恢复）`)
      setDeleteOpen(false)
      setConfirmName('')
      onTrashChanged?.()
      notifyRemoved(repoPath)
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '删除工作区失败')
      void loadPreview(false)
    } finally {
      setSubmitting('')
    }
  }

  const handleSaveSchedule = async (): Promise<void> => {
    if (!schedulePayload || submitting) {
      return
    }
    setSubmitting('schedule')
    try {
      const updated = await deliveryMutate<WorkspaceRemovalPreview>(
        '/api/projects/workspaces/schedule',
        {
          body: schedulePayload,
          confirmed: true
        }
      )
      setPreview(updated)
      setScheduleOpen(false)
      setConfirmName('')
      toast.success('工作区自动删除时间已保存')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '设置自动删除失败')
      void loadPreview(false)
    } finally {
      setSubmitting('')
    }
  }

  const handleCancelSchedule = async (): Promise<void> => {
    if (!preview || submitting) {
      return
    }
    setSubmitting('cancel')
    try {
      const updated = await deliveryMutate<WorkspaceRemovalPreview>(
        '/api/projects/workspaces/schedule',
        {
          body: {
            path: preview.path,
            revision: preview.revision,
            deleteAt: null
          },
          confirmed: true
        }
      )
      setPreview(updated)
      setScheduleOpen(false)
      toast.success('已取消自动删除')
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '取消自动删除失败')
      void loadPreview(false)
    } finally {
      setSubmitting('')
    }
  }

  const deleteButtonTitle = preview?.reason
    ? deletable
      ? `${preview.reason}（点击确认删除）`
      : `暂不可删除：${preview.reason}（点击查看详情）`
    : '删除选中的本地工作区（7 天内可从隔离回收区找回）'

  const scheduleButtonTitle = activeRule
    ? `已设置自动删除：${formatWorkspaceDeadline(activeRule.deleteAt)}${activeRule.message ? ` · ${activeRule.message}` : ''}`
    : '设置工作区到期自动删除'

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          'h-7 gap-1 text-2xs',
          activeRule &&
            'border-sky-500/40 bg-sky-500/10 text-sky-600 hover:bg-sky-500/15 dark:text-sky-400'
        )}
        disabled={Boolean(disabled) || Boolean(submitting)}
        title={scheduleButtonTitle}
        onClick={openScheduleDialog}
      >
        <Clock className="size-3.5" />
        {activeRule ? '已设自动删除' : '自动删除'}
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          'h-7 gap-1 text-2xs',
          deletable
            ? 'border-destructive/35 text-destructive hover:bg-destructive/10 hover:text-destructive'
            : 'text-muted-foreground hover:text-foreground'
        )}
        disabled={Boolean(disabled) || Boolean(submitting)}
        title={deleteButtonTitle}
        onClick={openDeleteDialog}
      >
        <Trash2 className="size-3.5" />
        删除工作区
      </Button>

      {deleteOpen ? (
        <WorkspaceDeleteModal
          repoPath={repoPath}
          folderName={folderName}
          preview={preview}
          loading={loading}
          previewError={previewError}
          confirmName={confirmName}
          submitting={submitting === 'delete'}
          canSubmit={Boolean(deletePayload)}
          onConfirmNameChange={setConfirmName}
          onReload={() => void loadPreview(false)}
          onSubmit={() => void handleDelete()}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}

      {scheduleOpen ? (
        <WorkspaceScheduleModal
          repoPath={repoPath}
          folderName={folderName}
          preview={preview}
          activeRule={activeRule}
          loading={loading}
          previewError={previewError}
          deleteAtLocal={deleteAtLocal}
          confirmName={confirmName}
          submitting={submitting === 'schedule' || submitting === 'cancel' ? submitting : ''}
          canSave={Boolean(schedulePayload)}
          onDeleteAtChange={setDeleteAtLocal}
          onConfirmNameChange={setConfirmName}
          onReload={() => void loadPreview(false)}
          onSave={() => void handleSaveSchedule()}
          onCancelRule={() => void handleCancelSchedule()}
          onClose={() => setScheduleOpen(false)}
        />
      ) : null}
    </>
  )
}
