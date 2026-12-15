import React from 'react'
import { Check, Copy, ExternalLink, Play, Settings2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { openDeliveryExternalUrl } from '../../lib/delivery-client'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import {
  buildJenkinsJobUrl,
  classifyEnvironmentTier,
  DEPLOYMENT_STATUS_LABELS,
  environmentTierLabel,
  formatDeployTime,
  isRunActive,
  statusTone,
  type DeploymentBinding,
  type DeploymentRun,
  type NativeCloudEnvironment
} from './deployments-types'

function tierBadgeClass(tier: string): string {
  if (tier === 'prod') {
    return 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400'
  }
  if (tier === 'stage') {
    return 'border-violet-500/35 bg-violet-500/10 text-violet-600 dark:text-violet-400'
  }
  if (tier === 'test') {
    return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
  }
  if (tier === 'dev') {
    return 'border-blue-500/35 bg-blue-500/10 text-blue-600 dark:text-blue-400'
  }
  return 'border-border bg-muted/40 text-muted-foreground'
}

export function CloudEnvCard({
  binding,
  latestRun,
  busy,
  copied,
  onDeploy,
  onInspectLog,
  onCopy
}: {
  binding: NativeCloudEnvironment
  latestRun?: DeploymentRun
  busy: boolean
  copied: boolean
  onDeploy: () => void
  onInspectLog: (run: DeploymentRun) => void
  onCopy: () => void
}): React.JSX.Element {
  const tier = classifyEnvironmentTier(binding.environment)
  const running = isRunActive(latestRun)
  return (
    <div
      className={cn(
        'flex flex-col rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-foreground/25',
        tier === 'prod' && 'border-t-2 border-t-red-500/70'
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            'rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none',
            tierBadgeClass(tier)
          )}
        >
          {environmentTierLabel(tier)}
        </span>
        <span className="text-[13px] font-semibold text-foreground">{binding.environment}</span>
        <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-700 dark:text-sky-400">
          云效
        </span>
      </div>
      <p className="mt-2 truncate text-xs text-foreground/90" title={binding.name}>
        {binding.name}
      </p>
      <button
        type="button"
        onClick={() => void openDeliveryExternalUrl(binding.url)}
        className="mt-1 inline-flex min-w-0 max-w-full items-center gap-1 truncate text-left font-mono text-[10.5px] text-muted-foreground hover:text-foreground hover:underline"
      >
        <span className="truncate">{binding.url}</span>
        <ExternalLink className="size-2.5 shrink-0" />
      </button>

      <div className="my-2.5 flex flex-wrap items-center gap-2 text-3xs text-muted-foreground">
        {latestRun ? (
          <>
            <DeliveryStatusPill
              label={
                latestRun.result || DEPLOYMENT_STATUS_LABELS[latestRun.status] || latestRun.status
              }
              tone={statusTone(latestRun.status)}
            />
            <span>{formatDeployTime(latestRun.createdAt)}</span>
          </>
        ) : (
          <span>暂无运行记录</span>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
        <Button
          type="button"
          size="sm"
          className="h-7 gap-1 px-2.5 text-2xs"
          disabled={running || busy}
          onClick={onDeploy}
        >
          <Play className="size-3" />
          {busy ? '加载分支...' : '部署'}
        </Button>
        {latestRun ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-2xs text-muted-foreground"
            onClick={() => onInspectLog(latestRun)}
          >
            查看日志
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          title="复制流水线地址"
          onClick={onCopy}
        >
          {copied ? (
            <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Copy className="size-3" />
          )}
        </Button>
      </div>
    </div>
  )
}

export function JenkinsEnvCard({
  binding,
  baseUrl,
  latestRun,
  busy,
  copied,
  onDeploy,
  onInspectLog,
  onCopy,
  onEdit,
  onDelete
}: {
  binding: DeploymentBinding
  baseUrl?: string
  latestRun?: DeploymentRun
  busy: boolean
  copied: boolean
  onDeploy: () => void
  onInspectLog: (run: DeploymentRun) => void
  onCopy: () => void
  onEdit: () => void
  onDelete: () => void
}): React.JSX.Element {
  const tier = classifyEnvironmentTier(binding.environment)
  const running = isRunActive(latestRun)
  const jobUrl = buildJenkinsJobUrl(baseUrl, binding.jobFullName)
  return (
    <div
      className={cn(
        'flex flex-col rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-foreground/25',
        tier === 'prod' && 'border-t-2 border-t-red-500/70'
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            'rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none',
            tierBadgeClass(tier)
          )}
        >
          {environmentTierLabel(tier)}
        </span>
        <span className="text-[13px] font-semibold text-foreground">{binding.environment}</span>
        <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
          Jenkins
        </span>
      </div>
      <p className="mt-2 truncate font-mono text-xs text-foreground/90" title={binding.jobFullName}>
        {binding.jobFullName}
      </p>
      {jobUrl ? (
        <button
          type="button"
          onClick={() => void openDeliveryExternalUrl(jobUrl)}
          className="mt-1 inline-flex min-w-0 max-w-full items-center gap-1 truncate text-left font-mono text-[10.5px] text-muted-foreground hover:text-foreground hover:underline"
        >
          <span className="truncate">{jobUrl}</span>
          <ExternalLink className="size-2.5 shrink-0" />
        </button>
      ) : null}

      <div className="my-2.5 flex flex-wrap items-center gap-2 text-3xs text-muted-foreground">
        {latestRun ? (
          <>
            <DeliveryStatusPill
              label={
                latestRun.result || DEPLOYMENT_STATUS_LABELS[latestRun.status] || latestRun.status
              }
              tone={statusTone(latestRun.status)}
            />
            <span>{formatDeployTime(latestRun.createdAt)}</span>
          </>
        ) : (
          <span>暂无运行记录</span>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border/70 pt-2.5">
        <Button
          type="button"
          size="sm"
          className="h-7 gap-1 px-2.5 text-2xs"
          disabled={running || busy}
          onClick={onDeploy}
        >
          <Play className="size-3" />
          {busy ? '读取参数...' : latestRun?.status === 'unknown' ? '核对后重试' : '部署'}
        </Button>
        {latestRun ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-2xs text-muted-foreground"
            onClick={() => onInspectLog(latestRun)}
          >
            查看日志
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          {jobUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              title="复制任务地址"
              onClick={onCopy}
            >
              {copied ? (
                <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="size-3" />
              )}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="icon-xs" title="编辑关联" onClick={onEdit}>
            <Settings2 className="size-3" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={running}
            title="解除关联"
            onClick={onDelete}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      </div>
    </div>
  )
}
