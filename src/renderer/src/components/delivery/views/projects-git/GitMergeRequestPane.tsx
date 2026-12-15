import React, { useEffect, useMemo, useState } from 'react'
import { ExternalLink, GitPullRequest, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { deliveryMutate, openDeliveryExternalUrl } from '../../lib/delivery-client'
import { DeliveryEmpty, DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import type { GitBranchItem, GitRemoteItem } from './GitCommitAndChangesPane'

export type MergeRequestInfo = {
  id: number
  title: string
  state: string
  sourceBranch: string
  targetBranch: string
  url: string
  author?: string
}

type MrPrep = {
  mode: 'api' | 'browser' | 'unavailable'
  provider: string
  url: string
  title: string
  description: string
  canCreate: boolean
  reason?: string
  sourceSha: string
  targetSha: string
  revision: string
  existing?: { id: number; url: string; title: string }
}

export function GitMergeRequestPane({
  repoPath,
  currentBranch,
  remotes,
  branches,
  selectedRemote,
  mrState,
  mrs,
  loading,
  error,
  onChangeRemote,
  onChangeState,
  onRefreshMrs
}: {
  repoPath: string
  currentBranch: string
  remotes: GitRemoteItem[]
  branches: GitBranchItem[]
  selectedRemote: string
  mrState: 'opened' | 'merged' | 'closed'
  mrs: MergeRequestInfo[]
  loading: boolean
  error?: string
  onChangeRemote: (remote: string) => void
  onChangeState: (state: 'opened' | 'merged' | 'closed') => void
  onRefreshMrs: () => void
}): React.JSX.Element {
  const [targetBranch, setTargetBranch] = useState('test')
  const [prep, setPrep] = useState<MrPrep | null>(null)
  const [mrTitle, setMrTitle] = useState('')
  const [mrDesc, setMrDesc] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [creating, setCreating] = useState(false)

  const branchNames = useMemo(
    () =>
      Array.from(
        new Set(
          branches
            .map((b) => (b.remote ? b.name.slice(b.name.indexOf('/') + 1) : b.name))
            .filter((n) => Boolean(n) && n !== 'HEAD')
        )
      ),
    [branches]
  )

  useEffect(() => {
    if (branchNames.length === 0 || branchNames.includes(targetBranch)) {
      return
    }
    const preferred =
      ['test', 'main', 'master', 'develop'].find(
        (name) => name !== currentBranch && branchNames.includes(name)
      ) ??
      branchNames.find((name) => name !== currentBranch) ??
      branchNames[0]
    if (preferred) {
      setTargetBranch(preferred)
    }
  }, [branchNames, currentBranch, targetBranch])

  useEffect(() => {
    setPrep(null)
  }, [repoPath, selectedRemote, currentBranch, targetBranch])

  const handlePrepare = async (): Promise<void> => {
    if (!selectedRemote || !currentBranch || !targetBranch) {
      return
    }
    setPreparing(true)
    try {
      const res = await deliveryMutate<MrPrep>('/api/projects/git/merge-request/prepare', {
        body: {
          path: repoPath,
          remote: selectedRemote,
          sourceBranch: currentBranch,
          targetBranch
        },
        confirmed: true
      })
      setPrep(res)
      setMrTitle(res.title || `${currentBranch} -> ${targetBranch}`)
      setMrDesc(res.description || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '准备 MR 失败')
    } finally {
      setPreparing(false)
    }
  }

  const handleCreate = async (): Promise<void> => {
    if (!prep) {
      return
    }
    if (prep.mode === 'browser' && prep.url) {
      await openDeliveryExternalUrl(prep.url)
      setPrep(null)
      return
    }
    setCreating(true)
    try {
      const res = await deliveryMutate<{
        ok?: boolean
        created?: boolean
        request?: { id?: number; url?: string; title?: string }
        title?: string
      }>('/api/projects/git/merge-request/create', {
        body: {
          path: repoPath,
          remote: selectedRemote,
          sourceBranch: currentBranch,
          targetBranch,
          title: mrTitle.trim(),
          description: mrDesc,
          expectedSourceSha: prep.sourceSha,
          expectedTargetSha: prep.targetSha,
          revision: prep.revision
        },
        confirmed: true
      })
      toast.success(`MR 已创建：${res.request?.title || res.title || mrTitle}`)
      setPrep(null)
      onRefreshMrs()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '创建 MR 失败')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          {remotes.length > 0 ? (
            <T3Select
              value={selectedRemote}
              onValueChange={onChangeRemote}
              ariaLabel="选择远端"
              className="w-[120px]"
              options={remotes.map((r) => ({ value: r.name, label: r.name }))}
            />
          ) : null}
          <T3Select
            value={mrState}
            onValueChange={(v) => onChangeState(v as 'opened' | 'merged' | 'closed')}
            ariaLabel="MR 状态"
            className="w-[115px]"
            options={[
              { value: 'opened', label: '打开中' },
              { value: 'merged', label: '已合并' },
              { value: 'closed', label: '已关闭' }
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-3xs text-muted-foreground">{currentBranch} →</span>
          <T3Select
            value={targetBranch}
            onValueChange={setTargetBranch}
            searchable
            ariaLabel="目标分支"
            className="w-[150px]"
            options={
              branchNames.length > 0
                ? branchNames.map((b) => ({ value: b, label: b }))
                : [
                    { value: 'test', label: 'test' },
                    { value: 'main', label: 'main' },
                    { value: 'master', label: 'master' }
                  ]
            }
          />
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={!selectedRemote || preparing}
            onClick={() => void handlePrepare()}
          >
            <Plus className="size-3" />
            {preparing ? '准备中...' : '准备创建 MR'}
          </Button>
        </div>
      </div>

      {prep ? (
        <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              创建 MR · {prep.provider} ({currentBranch} → {targetBranch})
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-3xs"
              onClick={() => setPrep(null)}
            >
              关闭
            </Button>
          </div>
          {prep.reason ? (
            <p className="text-2xs text-amber-700 dark:text-amber-400">{prep.reason}</p>
          ) : null}
          {prep.existing ? (
            <div className="flex items-center justify-between gap-2 rounded border border-border bg-card px-3 py-2 text-2xs">
              <span className="min-w-0 truncate">已存在相同分支 MR：{prep.existing.title}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 shrink-0 text-3xs"
                onClick={() => void openDeliveryExternalUrl(prep.existing!.url)}
              >
                查看已有 MR
              </Button>
            </div>
          ) : null}
          <input
            value={mrTitle}
            onChange={(e) => setMrTitle(e.target.value)}
            placeholder="MR 标题"
            className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <textarea
            value={mrDesc}
            onChange={(e) => setMrDesc(e.target.value)}
            rows={4}
            placeholder="变更说明..."
            className="scrollbar-sleek w-full rounded-md border border-input bg-transparent p-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              className="h-7 text-2xs"
              disabled={!prep.canCreate || creating}
              onClick={() => void handleCreate()}
            >
              {prep.mode === 'browser'
                ? '前往远端页面创建 ↗'
                : creating
                  ? '创建中...'
                  : '确认创建 MR'}
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <DeliveryEmpty loading title="读取 Merge Requests..." />
      ) : error ? (
        <DeliveryEmpty title="未能读取远端 Merge Request" description={error} />
      ) : mrs.length === 0 ? (
        <DeliveryEmpty title="当前筛选下暂无 Merge Request" />
      ) : (
        <div className="flex flex-col gap-2">
          {mrs.map((mr) => (
            <div
              key={String(mr.id)}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <GitPullRequest className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {mr.title}
                  </span>
                  <DeliveryStatusPill label={mr.state} />
                </div>
                <p className="mt-1 truncate font-mono text-3xs text-muted-foreground">
                  {mr.sourceBranch} → {mr.targetBranch}
                  {mr.author ? ` · ${mr.author}` : ''}
                </p>
              </div>
              {mr.url ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-2xs"
                  onClick={() => void openDeliveryExternalUrl(mr.url)}
                >
                  <ExternalLink className="size-3.5" />
                  查看 MR
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
