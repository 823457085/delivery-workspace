import React, { useState } from 'react'
import { Archive, Check, GitCommitHorizontal, Minus, Plus, Sparkles, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { DeliveryEmpty, DeliverySectionCard } from '../../components/DeliveryPrimitives'

export type GitFileItem = {
  status: string
  path: string
  staged: boolean
  unstaged: boolean
  untracked: boolean
  conflict: boolean
  originalPath?: string
}

export type GitBranchItem = {
  ref: string
  name: string
  sha: string
  current?: boolean
  remote?: boolean
  localBranch?: string
  upstreamRemote?: string
}

export type GitRemoteItem = {
  name: string
  fetchUrl?: string
  pushUrls?: string[]
}

export type GitStashItem = {
  ref: string
  sha: string
  message: string
  date?: string
}

export type GitLogItem = {
  sha: string
  shortSha?: string
  subject: string
  author?: string
  date?: string
}

export type GitSnapshotInfo = {
  revision?: string
  branch?: string
  upstream?: string
  clean?: boolean
  files?: GitFileItem[]
  branches?: GitBranchItem[]
  remotes?: GitRemoteItem[]
  stashes?: GitStashItem[]
  log?: GitLogItem[]
  counts?: { total: number; staged: number; unstaged: number; untracked: number; conflicts: number }
}

export function GitCommitAndChangesPane({
  snapshot,
  selectedFile,
  busyAction,
  onSelectFile,
  onRunAction,
  onCommitAssist
}: {
  snapshot: GitSnapshotInfo | null
  selectedFile: { path: string; staged: boolean } | null
  busyAction: string
  onSelectFile: (file: { path: string; staged: boolean }) => void
  onRunAction: (action: string, extra?: Record<string, unknown>) => Promise<boolean>
  onCommitAssist: () => Promise<string | null>
}): React.JSX.Element {
  const [commitMsg, setCommitMsg] = useState('')
  const files = snapshot?.files ?? []
  const stashes = snapshot?.stashes ?? []
  const logs = snapshot?.log ?? []
  const stagedCount = snapshot?.counts?.staged ?? files.filter((f) => f.staged).length

  const handleCommit = async (): Promise<void> => {
    if (!commitMsg.trim()) {
      return
    }
    const ok = await onRunAction('commit', { message: commitMsg.trim() })
    if (ok) {
      setCommitMsg('')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <DeliverySectionCard
        title="提交变更"
        meta={`已暂存 ${stagedCount} / 共 ${files.length}`}
        actions={
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-3xs"
              disabled={Boolean(busyAction) || files.length === 0}
              onClick={() => void onRunAction('stage-all')}
            >
              <Plus className="size-3" />
              全部暂存
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-3xs"
              disabled={Boolean(busyAction) || stagedCount === 0}
              onClick={() => void onRunAction('unstage-all')}
            >
              <Minus className="size-3" />
              全部取消
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-3xs"
              disabled={Boolean(busyAction) || files.length === 0}
              onClick={() => {
                const msg = window.prompt('输入 Stash 说明（可留空）：', '')
                if (msg !== null) {
                  void onRunAction('stash-push', { message: msg })
                }
              }}
            >
              <Archive className="size-3" />
              暂存贮藏
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2 p-3">
          <Textarea
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            placeholder="输入 Commit Message（先暂存变更文件后点击提交）..."
            className="min-h-[68px] font-mono text-xs md:text-xs"
          />
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={Boolean(busyAction) || files.length === 0}
              onClick={async () => {
                const suggestion = await onCommitAssist()
                if (suggestion) {
                  setCommitMsg(suggestion)
                }
              }}
            >
              <Sparkles className="size-3" />
              {busyAction === 'commit-assist' ? '分析中...' : 'AI 生成提交说明'}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={Boolean(busyAction) || stagedCount === 0 || !commitMsg.trim()}
              onClick={() => void handleCommit()}
            >
              <GitCommitHorizontal className="size-3.5" />
              {busyAction === 'commit' ? '提交中...' : `提交已暂存 (${stagedCount})`}
            </Button>
          </div>
        </div>
      </DeliverySectionCard>

      <DeliverySectionCard title="变更文件列表（点击查看精确 Diff）" meta={`${files.length}`}>
        {files.length === 0 ? (
          <DeliveryEmpty title="工作区干净，暂无未提交改动" />
        ) : (
          <div className="divide-y divide-border/60">
            {files.map((item) => {
              const active = selectedFile?.path === item.path
              return (
                <div
                  key={`${item.status}:${item.path}`}
                  className={cn(
                    'flex items-center justify-between gap-2 px-3 py-1.5 font-mono text-2xs transition-colors',
                    active ? 'bg-accent' : 'hover:bg-accent/40'
                  )}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectFile({ path: item.path, staged: item.staged && !item.unstaged })
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span
                      className={cn(
                        'w-6 shrink-0 text-center text-3xs font-semibold',
                        item.conflict
                          ? 'text-destructive'
                          : item.staged
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {item.status}
                    </span>
                    <span className="truncate text-foreground">{item.path}</span>
                    {item.staged ? (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                        staged
                      </span>
                    ) : null}
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    {!item.staged || item.unstaged ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={Boolean(busyAction)}
                        title="暂存此文件"
                        onClick={() => void onRunAction('stage', { files: [item.path] })}
                      >
                        <Plus className="size-3" />
                      </Button>
                    ) : null}
                    {item.staged ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={Boolean(busyAction)}
                        title="取消暂存"
                        onClick={() => void onRunAction('unstage', { files: [item.path] })}
                      >
                        <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={Boolean(busyAction)}
                      title="放弃工作区改动"
                      onClick={() => {
                        if (
                          window.confirm(`确认放弃文件「${item.path}」的本地修改？此操作不可恢复。`)
                        ) {
                          void onRunAction('discard', { files: [item.path], confirmed: true })
                        }
                      }}
                    >
                      <Undo2 className="size-3 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </DeliverySectionCard>

      {stashes.length > 0 ? (
        <DeliverySectionCard title="Stash 贮藏栈" meta={`${stashes.length}`}>
          <div className="divide-y divide-border/60">
            {stashes.map((s) => (
              <div
                key={s.ref}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-2xs"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 font-mono text-3xs text-muted-foreground">{s.ref}</span>
                  <span className="truncate text-foreground">{s.message}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-3xs"
                    disabled={Boolean(busyAction)}
                    onClick={() => void onRunAction('stash-pop', { stash: s.ref, stashSha: s.sha })}
                  >
                    Pop
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-3xs text-muted-foreground hover:text-destructive"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      if (window.confirm(`确认删除贮藏 ${s.ref}？`)) {
                        void onRunAction('stash-drop', {
                          stash: s.ref,
                          stashSha: s.sha,
                          confirmed: true
                        })
                      }
                    }}
                  >
                    删除
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </DeliverySectionCard>
      ) : null}

      {logs.length > 0 ? (
        <DeliverySectionCard title="最近提交记录" meta={`${logs.length}`}>
          <div className="divide-y divide-border/60">
            {logs.slice(0, 15).map((item) => (
              <div
                key={item.sha}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-2xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                    {item.shortSha || item.sha.slice(0, 7)}
                  </span>
                  <span className="truncate text-foreground">{item.subject}</span>
                </div>
                <span className="shrink-0 text-3xs text-muted-foreground">{item.author || ''}</span>
              </div>
            ))}
          </div>
        </DeliverySectionCard>
      ) : null}
    </div>
  )
}
