import React from 'react'
import { AlertTriangle, Clock, Copy, Loader2, RefreshCw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  formatWorkspaceDeadline,
  toDateTimeLocalValue,
  type WorkspaceCleanupRule,
  type WorkspaceRemovalPreview
} from './workspace-removal-helpers'

const SCHEDULE_PRESET_DAYS = [1, 3, 7] as const

export function WorkspaceDeleteModal({
  repoPath,
  folderName,
  preview,
  loading,
  previewError,
  confirmName,
  submitting,
  canSubmit,
  onConfirmNameChange,
  onReload,
  onSubmit,
  onClose
}: {
  repoPath: string
  folderName: string
  preview: WorkspaceRemovalPreview | null
  loading: boolean
  previewError: string
  confirmName: string
  submitting: boolean
  canSubmit: boolean
  onConfirmNameChange: (value: string) => void
  onReload: () => void
  onSubmit: () => void
  onClose: () => void
}): React.JSX.Element {
  const discardChanges = Boolean(preview?.requiresDiscardChanges)
  const blocked = Boolean(preview && !preview.eligible && !preview.requiresDiscardChanges)
  const ignoredFiles = preview?.ignoredFiles ?? []
  const sensitiveFiles = preview?.sensitiveIgnoredFiles ?? []

  const copyFolderName = (): void => {
    void navigator.clipboard?.writeText(folderName).then(
      () => toast.success(`已复制目录名：${folderName}`),
      () => toast.error('复制目录名失败')
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Trash2 className="size-4 text-destructive" />
            <h3 className="text-sm font-semibold text-foreground">删除本地工作区</h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            aria-label="关闭删除确认"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 font-mono text-2xs break-all text-foreground">
            {preview?.path || repoPath}
          </div>

          {loading && !preview ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              正在校验工作区 Git 状态与占用情况...
            </div>
          ) : previewError ? (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-xs text-destructive">
              {previewError}
            </div>
          ) : blocked ? (
            <div className="space-y-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-foreground">
              <div className="flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-4 shrink-0" />
                当前工作区暂不可删除
              </div>
              <p className="leading-relaxed text-muted-foreground">
                {preview?.reason || '未满足安全删除条件，请检查 Git 状态后重试。'}
              </p>
            </div>
          ) : preview ? (
            <>
              <div
                className={
                  discardChanges
                    ? 'space-y-1.5 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-xs text-foreground'
                    : 'space-y-1.5 rounded-lg border border-border bg-muted/20 p-3 text-xs text-foreground'
                }
              >
                {discardChanges ? (
                  <p className="font-medium text-destructive">
                    {preview.reason || '工作区有未提交改动，需手动确认丢弃后删除'}
                  </p>
                ) : null}
                <p className="leading-relaxed text-muted-foreground">
                  {discardChanges
                    ? '将删除本地工作区并丢弃暂存、未暂存、未跟踪文件及未完成的合并；7 天内可从本机隔离回收区找回。'
                    : '将立即删除本地工作区目录（Git Worktree 会自动注销元数据）；7 天内可从本机隔离回收区找回。'}
                </p>
              </div>

              {ignoredFiles.length > 0 ? (
                <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-2xs text-foreground">
                  <p className="font-medium text-amber-600 dark:text-amber-400">
                    检测到 {ignoredFiles.length} 个被 Git 忽略的本地文件
                    {sensitiveFiles.length > 0
                      ? `（含 ${sensitiveFiles.length} 个敏感配置文件）`
                      : ''}
                  </p>
                  <p className="font-mono text-3xs break-all text-muted-foreground">
                    {ignoredFiles.slice(0, 6).join('、')}
                    {ignoredFiles.length > 6 ? ' 等' : ''}
                  </p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-foreground">
                  <span>
                    请输入目录名{' '}
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs">
                      {folderName}
                    </code>{' '}
                    以确认删除
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 gap-1 px-1.5 text-3xs text-muted-foreground"
                    onClick={copyFolderName}
                  >
                    <Copy className="size-3" />
                    复制目录名
                  </Button>
                </div>
                <Input
                  autoFocus
                  value={confirmName}
                  disabled={submitting}
                  placeholder={folderName}
                  onChange={(e) => onConfirmNameChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canSubmit) {
                      e.preventDefault()
                      onSubmit()
                    }
                  }}
                  className="h-8 font-mono text-xs md:text-xs"
                />
              </div>
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-2xs"
            disabled={loading || submitting}
            onClick={onReload}
          >
            <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
            重新检测
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onClose}
            >
              取消
            </Button>
            {!blocked && !previewError && preview ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="gap-1 text-2xs"
                disabled={!canSubmit || submitting}
                onClick={onSubmit}
              >
                {submitting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                {submitting ? '删除中...' : discardChanges ? '丢弃改动并删除' : '确认删除'}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

export function WorkspaceScheduleModal({
  repoPath,
  folderName,
  preview,
  activeRule,
  loading,
  previewError,
  deleteAtLocal,
  confirmName,
  submitting,
  canSave,
  onDeleteAtChange,
  onConfirmNameChange,
  onReload,
  onSave,
  onCancelRule,
  onClose
}: {
  repoPath: string
  folderName: string
  preview: WorkspaceRemovalPreview | null
  activeRule: WorkspaceCleanupRule | null
  loading: boolean
  previewError: string
  deleteAtLocal: string
  confirmName: string
  submitting: '' | 'schedule' | 'cancel'
  canSave: boolean
  onDeleteAtChange: (value: string) => void
  onConfirmNameChange: (value: string) => void
  onReload: () => void
  onSave: () => void
  onCancelRule: () => void
  onClose: () => void
}): React.JSX.Element {
  const applyPresetDays = (days: number): void => {
    const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
    target.setSeconds(0, 0)
    onDeleteAtChange(toDateTimeLocalValue(target))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[520px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">自动删除当前工作区</h3>
          </div>
          <button
            type="button"
            disabled={Boolean(submitting)}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            aria-label="关闭自动删除设置"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 font-mono text-2xs break-all text-foreground">
            {preview?.path || repoPath}
          </div>

          {activeRule ? (
            <div className="space-y-1 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-2xs">
              <p className="font-medium text-foreground">
                当前已设置自动删除：{formatWorkspaceDeadline(activeRule.deleteAt)}
              </p>
              {activeRule.message ? (
                <p className="text-muted-foreground">{activeRule.message}</p>
              ) : null}
            </div>
          ) : null}

          {loading && !preview ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              正在读取工作区排程状态...
            </div>
          ) : previewError ? (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-xs text-destructive">
              {previewError}
            </div>
          ) : preview && !preview.canSchedule ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-muted-foreground">
              {preview.reason || '当前工作区不支持设置自动删除。'}
            </div>
          ) : preview ? (
            <>
              <p className="text-2xs leading-relaxed text-muted-foreground">
                到期后将自动把本地工作区移入隔离回收区（保留 7
                天）。若有未提交改动、未推送提交或正在被任务占用会自动跳过；工作台关闭后会在下次启动时检查。
              </p>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-foreground">自动删除时间</label>
                  <div className="flex items-center gap-1">
                    {SCHEDULE_PRESET_DAYS.map((days) => (
                      <button
                        key={days}
                        type="button"
                        disabled={Boolean(submitting)}
                        onClick={() => applyPresetDays(days)}
                        className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        +{days} 天
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="datetime-local"
                  value={deleteAtLocal}
                  disabled={Boolean(submitting)}
                  onChange={(e) => onDeleteAtChange(e.target.value)}
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-foreground">
                  请输入目录名{' '}
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs">
                    {folderName}
                  </code>{' '}
                  确认设置
                </label>
                <Input
                  value={confirmName}
                  disabled={Boolean(submitting)}
                  placeholder={folderName}
                  onChange={(e) => onConfirmNameChange(e.target.value)}
                  className="h-8 font-mono text-xs md:text-xs"
                />
              </div>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-2xs"
              disabled={loading || Boolean(submitting)}
              onClick={onReload}
            >
              <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            {activeRule ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-2xs"
                disabled={Boolean(submitting) || loading}
                onClick={onCancelRule}
              >
                {submitting === 'cancel' ? '取消中...' : '取消自动删除'}
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={Boolean(submitting)}
              onClick={onClose}
            >
              关闭
            </Button>
            {preview?.canSchedule ? (
              <Button
                type="button"
                size="sm"
                className="text-2xs"
                disabled={!canSave || Boolean(submitting)}
                onClick={onSave}
              >
                {submitting === 'schedule' ? '保存中...' : '保存时间'}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
