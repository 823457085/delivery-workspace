import React from 'react'
import {
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitPullRequest,
  Layers,
  Sparkles
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl, openDeliveryLocalPath } from '../lib/delivery-client'
import { launchOrcaAgentTask, openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../components/DeliveryPrimitives'

export type LocalProjectItem = {
  folderName: string
  path: string
  displayName: string
  repository?: string
  branch: string
  upstream?: string
  ahead: number
  behind: number
  changed: number
  staged: number
  modified: number
  untracked: number
  clean: boolean
  webUrl?: string
  headCommitMessage?: string
}

export type GitSnapshotInfo = {
  status?: { path: string; status: string }[]
}

export type MergeRequestInfo = {
  id?: string | number
  iid?: number
  title: string
  state?: string
  sourceBranch?: string
  targetBranch?: string
  webUrl?: string
  url?: string
}

export function ProjectGitInspector({
  selected,
  snapshot,
  diffText,
  mrs,
  detailTab,
  detailLoading,
  onDetailTabChange
}: {
  selected: LocalProjectItem | null
  snapshot: GitSnapshotInfo | null
  diffText: string
  mrs: MergeRequestInfo[]
  detailTab: 'overview' | 'diff' | 'mr'
  detailLoading: boolean
  onDetailTabChange: (tab: 'overview' | 'diff' | 'mr') => void
}): React.JSX.Element {
  if (!selected) {
    return <DeliveryEmpty title="选择一个本地仓库查看详情、Diff 与 MR" />
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FolderGit2 className="size-4 shrink-0 text-muted-foreground" />
            <h2 className="truncate text-[14px] font-semibold text-foreground">
              {selected.displayName || selected.folderName}
            </h2>
            <DeliveryStatusPill
              label={selected.clean ? '工作区干净' : `${selected.changed} 项变更`}
              tone={selected.clean ? 'success' : 'warning'}
            />
          </div>
          <p className="mt-0.5 truncate font-mono text-2xs text-muted-foreground">
            {selected.path}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() =>
              void openProjectInOrcaWorkspace(
                selected.path,
                selected.displayName || selected.folderName
              )
            }
          >
            <Layers className="size-3.5" />
            在工作区打开
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() =>
              void launchOrcaAgentTask({
                name: selected.folderName,
                prompt: `在仓库 ${selected.displayName || selected.folderName}（分支 ${selected.branch}）执行开发或代码审查任务`,
                repoPath: selected.path,
                displayName: selected.displayName || selected.folderName,
                baseBranch: selected.branch
              })
            }
          >
            <Sparkles className="size-3.5" />
            启动 Agent 开发
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => void openDeliveryLocalPath(selected.path)}
          >
            <FolderOpen className="size-3.5" />
            Finder
          </Button>
          {selected.webUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => void openDeliveryExternalUrl(selected.webUrl!)}
            >
              <ExternalLink className="size-3.5" />
              远端仓库
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-border px-5 py-1.5">
        {(
          [
            ['overview', '仓库概览与提交'],
            ['diff', '工作区 Diff'],
            ['mr', `Merge Requests (${mrs.length})`]
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onDetailTabChange(id)}
            className={cn(
              'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
              detailTab === id
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-accent/50'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        {detailTab === 'overview' ? (
          <div className="flex flex-col gap-4">
            <DeliverySectionCard title="Git 状态">
              <DeliveryKeyValueRow label="当前分支" value={selected.branch} mono />
              <DeliveryKeyValueRow label="上游跟踪" value={selected.upstream || '未绑定'} mono />
              <DeliveryKeyValueRow
                label="领先 / 落后"
                value={`↑${selected.ahead} / ↓${selected.behind}`}
                mono
              />
              <DeliveryKeyValueRow
                label="变更明细"
                value={`已暂存 ${selected.staged} · 已修改 ${selected.modified} · 未跟踪 ${selected.untracked}`}
              />
              {selected.repository ? (
                <DeliveryKeyValueRow label="远端仓库" value={selected.repository} mono />
              ) : null}
            </DeliverySectionCard>

            {selected.headCommitMessage ? (
              <DeliverySectionCard title="最新提交信息">
                <pre className="whitespace-pre-wrap p-3.5 font-mono text-2xs leading-relaxed text-foreground">
                  {selected.headCommitMessage}
                </pre>
              </DeliverySectionCard>
            ) : null}

            {snapshot?.status && snapshot.status.length > 0 ? (
              <DeliverySectionCard title="变更文件列表" meta={`${snapshot.status.length}`}>
                <div className="divide-y divide-border/60">
                  {snapshot.status.map((item) => (
                    <div
                      key={`${item.status}:${item.path}`}
                      className="flex items-center justify-between gap-2 px-3.5 py-1.5 font-mono text-2xs"
                    >
                      <span className="truncate text-foreground">{item.path}</span>
                      <span className="shrink-0 text-muted-foreground">{item.status}</span>
                    </div>
                  ))}
                </div>
              </DeliverySectionCard>
            ) : null}
          </div>
        ) : detailTab === 'diff' ? (
          detailLoading ? (
            <DeliveryEmpty loading title="加载 Diff..." />
          ) : !diffText.trim() ? (
            <DeliveryEmpty
              title="当前工作区没有可展示的 Diff"
              description="在工作区打开后，可使用 Monaco 并排 Diff 与行内审查批注"
            />
          ) : (
            <pre className="overflow-x-auto rounded-xl border border-border bg-card p-3.5 font-mono text-2xs leading-relaxed text-foreground">
              {diffText.slice(0, 60_000)}
            </pre>
          )
        ) : mrs.length === 0 ? (
          <DeliveryEmpty
            title="未发现打开中的 Merge Request"
            description="可在远端 GitLab / Codeup 或右侧 Source Control 面板中创建并审查 MR"
          />
        ) : (
          <div className="flex flex-col gap-2">
            {mrs.map((mr, i) => (
              <div
                key={String(mr.id ?? mr.iid ?? i)}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <GitPullRequest className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate text-[13px] font-medium text-foreground">
                      {mr.title}
                    </span>
                    {mr.state ? <DeliveryStatusPill label={mr.state} /> : null}
                  </div>
                  {mr.sourceBranch || mr.targetBranch ? (
                    <p className="mt-1 font-mono text-3xs text-muted-foreground">
                      {mr.sourceBranch} → {mr.targetBranch}
                    </p>
                  ) : null}
                </div>
                {mr.webUrl || mr.url ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => void openDeliveryExternalUrl((mr.webUrl || mr.url)!)}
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
    </>
  )
}
