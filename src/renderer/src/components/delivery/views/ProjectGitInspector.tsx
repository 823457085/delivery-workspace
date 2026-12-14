import React from 'react'
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitBranchPlus,
  Layers,
  RefreshCw,
  Sparkles,
  Terminal
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl, openDeliveryLocalPath } from '../lib/delivery-client'
import { launchOrcaAgentTask, openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../components/DeliveryPrimitives'
import {
  GitCommitAndChangesPane,
  type GitSnapshotInfo
} from './projects-git/GitCommitAndChangesPane'
import { GitMergeRequestPane, type MergeRequestInfo } from './projects-git/GitMergeRequestPane'

export type { GitSnapshotInfo, MergeRequestInfo }

export type LocalProjectItem = {
  projectId?: string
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

export function ProjectGitInspector({
  selected,
  snapshot,
  selectedFile,
  diffText,
  diffLoading,
  mrs,
  mrRemote,
  mrState,
  mrLoading,
  mrError,
  detailTab,
  busyAction,
  onDetailTabChange,
  onSelectFile,
  onChangeMrRemote,
  onChangeMrState,
  onRefreshMrs,
  onRunGitAction,
  onCommitAssist,
  onOpenExternalTool
}: {
  selected: LocalProjectItem | null
  snapshot: GitSnapshotInfo | null
  selectedFile: { path: string; staged: boolean } | null
  diffText: string
  diffLoading: boolean
  mrs: MergeRequestInfo[]
  mrRemote: string
  mrState: 'opened' | 'merged' | 'closed'
  mrLoading: boolean
  mrError?: string
  detailTab: 'overview' | 'diff' | 'mr'
  busyAction: string
  onDetailTabChange: (tab: 'overview' | 'diff' | 'mr') => void
  onSelectFile: (file: { path: string; staged: boolean }) => void
  onChangeMrRemote: (remote: string) => void
  onChangeMrState: (state: 'opened' | 'merged' | 'closed') => void
  onRefreshMrs: () => void
  onRunGitAction: (action: string, extra?: Record<string, unknown>) => Promise<boolean>
  onCommitAssist: () => Promise<string | null>
  onOpenExternalTool: (tool: 'cursor' | 'terminal') => void
}): React.JSX.Element {
  if (!selected) {
    return <DeliveryEmpty title="选择一个本地仓库查看详情、Diff 与 MR" />
  }

  const branches = snapshot?.branches ?? []
  const currentBranchObj = branches.find((b) => b.current)
  const remotes = snapshot?.remotes ?? []
  const defaultRemote = mrRemote || remotes[0]?.name || 'origin'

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
            启动 Agent
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => onOpenExternalTool('terminal')}
          >
            <Terminal className="size-3.5" />
            终端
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
              远端
            </Button>
          ) : null}
        </div>
      </div>

      {/* Interactive Git Branch & Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/15 px-5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {branches.length > 0 ? (
            <T3Select
              value={currentBranchObj?.ref || ''}
              onValueChange={(ref) => void onRunGitAction('switch', { ref })}
              searchable
              disabled={Boolean(busyAction)}
              placeholder={selected.branch}
              ariaLabel="切换分支"
              className="w-[210px]"
              options={branches.map((b) => ({
                value: b.ref,
                label: b.name,
                badge: b.remote ? '远端' : b.current ? '当前' : undefined
              }))}
            />
          ) : (
            <span className="font-mono text-2xs text-foreground">{selected.branch}</span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={Boolean(busyAction)}
            onClick={() => {
              const name = window.prompt('输入要新建并切换的分支名（如 feature/xxx）：')
              if (name && name.trim()) {
                void onRunGitAction('create-branch', { branch: name.trim() })
              }
            }}
          >
            <GitBranchPlus className="size-3" />
            新建分支
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={Boolean(busyAction)}
            onClick={() => void onRunGitAction('fetch', { remote: defaultRemote })}
          >
            <RefreshCw className={cn('size-3', busyAction === 'fetch' && 'animate-spin')} />
            Fetch
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={Boolean(busyAction)}
            onClick={() => void onRunGitAction('pull')}
          >
            <ArrowDown className="size-3" />
            Pull {selected.behind > 0 ? `(${selected.behind})` : ''}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={Boolean(busyAction)}
            onClick={() => void onRunGitAction('push', { remote: defaultRemote })}
          >
            <ArrowUp className="size-3" />
            Push {selected.ahead > 0 ? `(${selected.ahead})` : ''}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-border px-5 py-1.5">
        {(
          [
            ['overview', `变更与提交 (${snapshot?.files?.length ?? 0})`],
            [
              'diff',
              selectedFile ? `文件 Diff · ${selectedFile.path.split('/').at(-1)}` : '文件 Diff'
            ],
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
            <DeliverySectionCard title="仓库概览">
              <DeliveryKeyValueRow
                label="当前分支"
                value={snapshot?.branch || selected.branch}
                mono
              />
              <DeliveryKeyValueRow
                label="上游跟踪"
                value={snapshot?.upstream || selected.upstream || '未绑定'}
                mono
              />
              <DeliveryKeyValueRow
                label="领先 / 落后"
                value={`↑${selected.ahead} / ↓${selected.behind}`}
                mono
              />
              {selected.repository ? (
                <DeliveryKeyValueRow label="远端仓库" value={selected.repository} mono />
              ) : null}
            </DeliverySectionCard>

            <GitCommitAndChangesPane
              snapshot={snapshot}
              selectedFile={selectedFile}
              busyAction={busyAction}
              onSelectFile={(file) => {
                onSelectFile(file)
                onDetailTabChange('diff')
              }}
              onRunAction={onRunGitAction}
              onCommitAssist={onCommitAssist}
            />
          </div>
        ) : detailTab === 'diff' ? (
          <div className="flex flex-col gap-3">
            {(snapshot?.files?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <T3Select
                  value={selectedFile?.path || ''}
                  onValueChange={(filePath) => {
                    const f = snapshot?.files?.find((x) => x.path === filePath)
                    onSelectFile({ path: filePath, staged: Boolean(f?.staged && !f?.unstaged) })
                  }}
                  searchable
                  ariaLabel="选择查看 Diff 的文件"
                  className="w-[340px]"
                  options={(snapshot?.files ?? []).map((f) => ({
                    value: f.path,
                    label: f.path,
                    badge: f.status
                  }))}
                />
                {selectedFile ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectFile({ path: selectedFile.path, staged: false })}
                      className={cn(
                        'rounded px-2 py-1 text-3xs',
                        !selectedFile.staged ? 'bg-accent text-foreground' : 'text-muted-foreground'
                      )}
                    >
                      工作区改动
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectFile({ path: selectedFile.path, staged: true })}
                      className={cn(
                        'rounded px-2 py-1 text-3xs',
                        selectedFile.staged ? 'bg-accent text-foreground' : 'text-muted-foreground'
                      )}
                    >
                      已暂存改动
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {diffLoading ? (
              <DeliveryEmpty loading title="加载文件 Diff..." />
            ) : !diffText.trim() ? (
              <DeliveryEmpty title="当前文件没有可展示的 Diff" />
            ) : (
              <pre className="scrollbar-sleek overflow-x-auto rounded-xl border border-border bg-card p-3.5 font-mono text-2xs leading-relaxed text-foreground">
                {diffText.slice(0, 80_000)}
              </pre>
            )}
          </div>
        ) : (
          <GitMergeRequestPane
            repoPath={selected.path}
            currentBranch={snapshot?.branch || selected.branch}
            remotes={remotes}
            branches={branches}
            selectedRemote={defaultRemote}
            mrState={mrState}
            mrs={mrs}
            loading={mrLoading}
            error={mrError}
            onChangeRemote={onChangeMrRemote}
            onChangeState={onChangeMrState}
            onRefreshMrs={onRefreshMrs}
          />
        )}
      </div>
    </>
  )
}
