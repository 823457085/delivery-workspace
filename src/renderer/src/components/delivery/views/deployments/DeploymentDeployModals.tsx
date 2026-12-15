import React from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { openDeliveryExternalUrl } from '../../lib/delivery-client'
import { DeploymentModalShell } from './DeploymentModalShell'
import type {
  DeploymentBinding,
  DeploymentProject,
  JenkinsJob,
  NativeCloudEnvironment,
  YunxiaoPipeline
} from './deployments-types'

export function JenkinsDeployModal({
  projectName,
  binding,
  job,
  parameters,
  onChangeParam,
  unknownPrevious,
  acknowledgeUnknown,
  onChangeAcknowledge,
  submitting,
  onClose,
  onSubmit
}: {
  projectName: string
  binding: DeploymentBinding
  job: JenkinsJob
  parameters: Record<string, string | boolean>
  onChangeParam: (name: string, value: string | boolean) => void
  unknownPrevious: boolean
  acknowledgeUnknown: boolean
  onChangeAcknowledge: (v: boolean) => void
  submitting: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  const unsupported = job.parameters.filter((item) => item.type === 'unsupported')
  const editableParams = job.parameters.filter((item) => item.type !== 'unsupported')
  const canDeploy =
    job.buildable &&
    unsupported.length === 0 &&
    !submitting &&
    (!unknownPrevious || acknowledgeUnknown)

  return (
    <DeploymentModalShell
      title={unknownPrevious ? '核对后重新发起 Jenkins 部署' : '确认 Jenkins 部署'}
      busy={submitting}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={!canDeploy} onClick={onSubmit}>
            {submitting ? '提交中...' : '确认部署'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border border-border/70 bg-muted/20 p-3 text-xs">
        <span className="text-muted-foreground">项目</span>
        <span className="font-medium text-foreground">{projectName}</span>
        <span className="text-muted-foreground">环境</span>
        <span className="font-mono text-foreground">{binding.environment}</span>
        <span className="text-muted-foreground">Jenkins 任务</span>
        <button
          type="button"
          onClick={() => void openDeliveryExternalUrl(job.url)}
          className="inline-flex min-w-0 max-w-full items-center gap-1 text-left font-mono text-blue-600 hover:underline dark:text-blue-400"
        >
          <span className="truncate">{job.fullName}</span>
          <ExternalLink className="size-3 shrink-0" />
        </button>
      </div>

      {unknownPrevious ? (
        <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-2xs text-amber-800 dark:text-amber-200">
          <p>上次请求结果待确认，请先核对 Jenkins 中没有正在执行的同次构建后再重新发起。</p>
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={acknowledgeUnknown}
              disabled={submitting}
              onChange={(e) => onChangeAcknowledge(e.target.checked)}
              className="size-3.5 accent-amber-400"
            />
            已在 Jenkins 核对，确认可重新发起
          </label>
        </div>
      ) : null}

      {!job.buildable ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          当前 Jenkins 任务不可构建，请在 Jenkins 中核对任务状态。
        </p>
      ) : null}

      {unsupported.length > 0 ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          包含暂不支持的任务参数：{unsupported.map((p) => p.name).join('、')}，请前往 Jenkins
          控制台手动触发。
        </p>
      ) : null}

      {editableParams.length === 0 ? (
        <p className="text-xs text-muted-foreground">此 Jenkins 任务没有需要填写的构建参数。</p>
      ) : (
        <div className="space-y-3">
          {editableParams.map((param) => (
            <div key={param.name} className="space-y-1">
              <label className="block text-xs font-medium text-foreground">{param.name}</label>
              {param.type === 'boolean' ? (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={Boolean(parameters[param.name])}
                    disabled={submitting}
                    onChange={(e) => onChangeParam(param.name, e.target.checked)}
                    className="size-4 accent-foreground"
                  />
                  <span>{parameters[param.name] ? '已开启 (true)' : '未开启 (false)'}</span>
                </label>
              ) : param.type === 'choice' ? (
                <T3Select
                  value={String(parameters[param.name] ?? '')}
                  onValueChange={(v) => onChangeParam(param.name, v)}
                  variant="default"
                  disabled={submitting}
                  className="w-full"
                  options={(param.choices ?? []).map((choice) => ({
                    value: choice,
                    label: choice || '(留空)'
                  }))}
                />
              ) : (
                <input
                  type={param.type === 'password' ? 'password' : 'text'}
                  value={String(parameters[param.name] ?? '')}
                  disabled={submitting}
                  autoComplete={param.type === 'password' ? 'new-password' : 'off'}
                  onChange={(e) => onChangeParam(param.name, e.target.value)}
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                />
              )}
              {param.description ? (
                <p className="text-3xs text-muted-foreground">{param.description}</p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </DeploymentModalShell>
  )
}

export function YunxiaoDeployModal({
  project,
  binding,
  pipeline,
  branches,
  onChangeBranch,
  unknownPrevious,
  acknowledgeUnknown,
  onChangeAcknowledge,
  submitting,
  onClose,
  onSubmit
}: {
  project: DeploymentProject
  binding: NativeCloudEnvironment
  pipeline: YunxiaoPipeline
  branches: Record<string, string>
  onChangeBranch: (repo: string, branch: string) => void
  unknownPrevious: boolean
  acknowledgeUnknown: boolean
  onChangeAcknowledge: (v: boolean) => void
  submitting: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  const hasEmptyBranch = Object.values(branches).some((branch) => !branch.trim())
  const canSubmit = !submitting && !hasEmptyBranch && (!unknownPrevious || acknowledgeUnknown)

  return (
    <DeploymentModalShell
      title="确认云效部署"
      busy={submitting}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={!canSubmit} onClick={onSubmit}>
            {submitting ? '提交中...' : '确认部署'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border border-border/70 bg-muted/20 p-3 text-xs">
        <span className="text-muted-foreground">项目</span>
        <span className="font-medium text-foreground">{project.name}</span>
        <span className="text-muted-foreground">环境</span>
        <span className="font-mono text-foreground">{binding.environment}</span>
        <span className="text-muted-foreground">云效流水线</span>
        <span className="font-medium text-foreground">{pipeline.name}</span>
      </div>

      <div className="space-y-3">
        {pipeline.sources.map((source) => (
          <div key={source.repo} className="space-y-1">
            <label className="block font-mono text-2xs text-muted-foreground">{source.repo}</label>
            <input
              type="text"
              value={branches[source.repo] ?? ''}
              disabled={submitting}
              placeholder="输入部署分支"
              onChange={(e) => onChangeBranch(source.repo, e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
        ))}
      </div>

      {unknownPrevious ? (
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-2xs text-amber-800 dark:text-amber-200">
          <input
            type="checkbox"
            checked={acknowledgeUnknown}
            disabled={submitting}
            onChange={(e) => onChangeAcknowledge(e.target.checked)}
            className="size-3.5 accent-amber-400"
          />
          已核对上次云效提交结果，确认可重新发起
        </label>
      ) : null}
    </DeploymentModalShell>
  )
}
