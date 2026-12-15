import React from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { launchOrcaAgentTask } from '../../lib/orca-bridge'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'

export type JiraFixProject = {
  projectKey: string
  name: string
  repository: string
  parentDirectory: string
  baseBranch: string
}

export type ResolvedJiraFix = {
  issue?: {
    key: string
    summary: string
    url?: string
    status?: string
    priority?: string
    projectName?: string
    description?: string
  }
  candidates?: JiraFixProject[]
  projects?: JiraFixProject[]
  projectWarning?: string
}

export function JiraFixResolveBanner({
  resolved,
  repos,
  selectedRepo,
  baseBranch,
  fixBranch,
  starting,
  onSelectRepo,
  onChangeBaseBranch,
  onChangeFixBranch,
  onStartPersisted
}: {
  resolved: ResolvedJiraFix
  repos: JiraFixProject[]
  selectedRepo: string
  baseBranch: string
  fixBranch: string
  starting: boolean
  onSelectRepo: (repo: string) => void
  onChangeBaseBranch: (v: string) => void
  onChangeFixBranch: (v: string) => void
  onStartPersisted: () => void
}): React.JSX.Element | null {
  if (!resolved.issue) {
    return null
  }
  const issue = resolved.issue
  return (
    <div className="flex flex-col gap-2.5 border-b border-border bg-accent/35 px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-2xs font-semibold text-foreground">{issue.key}</span>
          {issue.status ? <DeliveryStatusPill label={issue.status} /> : null}
          <span className="truncate text-[13px] font-medium text-foreground">{issue.summary}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 text-2xs"
            disabled={starting || !selectedRepo}
            onClick={onStartPersisted}
          >
            <Sparkles className="size-3.5" />
            {starting ? '启动中...' : '创建修复台账并自动修复'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-2xs"
            onClick={() =>
              void launchOrcaAgentTask({
                name: issue.key.toLowerCase(),
                prompt: `修复 Jira 缺陷 ${issue.key}：${issue.summary}\n${issue.description || ''}`,
                jiraKey: issue.key,
                jiraTitle: issue.summary,
                jiraUrl: issue.url
              })
            }
          >
            仅在本地会话修复
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <T3Select
          value={selectedRepo}
          onValueChange={onSelectRepo}
          searchable
          placeholder="选择匹配的代码仓库..."
          className="w-[280px] max-w-full"
          options={repos.map((p) => ({
            value: p.repository,
            label: p.name,
            description: p.repository
          }))}
        />
        <Input
          value={baseBranch}
          onChange={(e) => onChangeBaseBranch(e.target.value)}
          placeholder="基准分支如 master"
          className="h-7 w-[140px] font-mono text-2xs md:text-2xs"
        />
        <Input
          value={fixBranch}
          onChange={(e) => onChangeFixBranch(e.target.value)}
          placeholder="修复分支 feature/..."
          className="h-7 w-[220px] font-mono text-2xs md:text-2xs"
        />
      </div>
    </div>
  )
}
