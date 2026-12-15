import React from 'react'
import {
  ArrowDownToLine,
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Search
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl } from '../../lib/delivery-client'
import type { DeploymentRun, DeploymentRunStep } from './deployments-types'

export function DeploymentLogToolbar({
  selectedRun,
  logJobs,
  logJobId,
  onChangeLogJob,
  logKeyword,
  onChangeKeyword,
  logLevelFilter,
  onChangeLevelFilter,
  totalLines,
  issueCount,
  followLog,
  onChangeFollowLog,
  hasLogText,
  copiedLog,
  manualRefreshing,
  resolving,
  onCopyLog,
  onDownloadLog,
  onScrollBottom,
  onManualRefresh,
  onResolveStuck
}: {
  selectedRun: DeploymentRun
  logJobs: DeploymentRunStep[]
  logJobId: string
  onChangeLogJob: (jobId: string) => void
  logKeyword: string
  onChangeKeyword: (value: string) => void
  logLevelFilter: 'all' | 'issues'
  onChangeLevelFilter: (value: 'all' | 'issues') => void
  totalLines: number
  issueCount: number
  followLog: boolean
  onChangeFollowLog: (value: boolean) => void
  hasLogText: boolean
  copiedLog: boolean
  manualRefreshing: boolean
  resolving: boolean
  onCopyLog: () => void
  onDownloadLog: () => void
  onScrollBottom: () => void
  onManualRefresh: () => void
  onResolveStuck: () => void
}): React.JSX.Element {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      {selectedRun.provider === 'yunxiao' && logJobs.length > 0 ? (
        <T3Select
          value={logJobId}
          onValueChange={onChangeLogJob}
          ariaLabel="选择日志任务"
          className="w-[175px]"
          options={logJobs.map((job) => ({
            value: job.jobId!,
            label: job.name,
            badge: job.status
          }))}
        />
      ) : null}
      <div className="flex h-7 w-[170px] items-center gap-1.5 rounded-md border border-input bg-transparent px-2 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[2px] focus-within:ring-ring/40 dark:bg-input/30">
        <Search className="size-3 shrink-0 text-muted-foreground" />
        <input
          value={logKeyword}
          onChange={(e) => onChangeKeyword(e.target.value)}
          placeholder="检索日志行..."
          className="min-w-0 flex-1 bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </div>
      <button
        type="button"
        onClick={() => onChangeLevelFilter('all')}
        className={cn(
          'h-7 rounded-md border px-2 text-3xs transition-colors',
          logLevelFilter === 'all'
            ? 'border-foreground/30 bg-accent text-foreground'
            : 'border-border/70 text-muted-foreground hover:bg-accent/40'
        )}
      >
        全部 {totalLines}
      </button>
      <button
        type="button"
        onClick={() => onChangeLevelFilter(logLevelFilter === 'issues' ? 'all' : 'issues')}
        className={cn(
          'h-7 rounded-md border px-2 text-3xs transition-colors',
          logLevelFilter === 'issues'
            ? 'border-destructive/50 bg-destructive/15 text-destructive'
            : 'border-border/70 text-muted-foreground hover:bg-accent/40'
        )}
      >
        异常/告警 {issueCount}
      </button>

      <div className="ml-auto flex flex-wrap items-center gap-1">
        <label className="flex cursor-pointer items-center gap-1 px-1.5 text-3xs text-muted-foreground">
          <input
            type="checkbox"
            checked={followLog}
            onChange={(e) => onChangeFollowLog(e.target.checked)}
            className="size-3 accent-foreground"
          />
          跟随
        </label>
        {selectedRun.buildUrl ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-3xs"
            onClick={() => void openDeliveryExternalUrl(selectedRun.buildUrl!)}
          >
            <ExternalLink className="size-3" />
            打开构建
          </Button>
        ) : null}
        {hasLogText ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs"
              onClick={onCopyLog}
            >
              {copiedLog ? <Check className="size-3" /> : <Copy className="size-3" />}
              复制
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-3xs"
              onClick={onDownloadLog}
            >
              <Download className="size-3" />
              .log
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="跳至日志底部"
              onClick={onScrollBottom}
            >
              <ArrowDownToLine className="size-3" />
            </Button>
          </>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-3xs"
          disabled={manualRefreshing}
          onClick={onManualRefresh}
        >
          <RefreshCw className={cn('size-3', manualRefreshing && 'animate-spin')} />
          刷新
        </Button>
        {['dispatching', 'queued', 'running', 'unknown'].includes(selectedRun.status) ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 border-amber-500/40 px-2 text-3xs text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
            disabled={resolving}
            onClick={onResolveStuck}
          >
            标记已结束
          </Button>
        ) : null}
      </div>
    </div>
  )
}
