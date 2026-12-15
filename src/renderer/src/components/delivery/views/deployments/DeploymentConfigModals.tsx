import React from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { DeploymentModalShell } from './DeploymentModalShell'
import {
  isValidManualDeploymentUrl,
  type DeploymentProject,
  type JenkinsJob
} from './deployments-types'

export function ManualDeploymentModal({
  projects,
  form,
  onChange,
  saving,
  onClose,
  onSubmit
}: {
  projects: DeploymentProject[]
  form: { projectId: string; environment: string; url: string }
  onChange: (next: { projectId: string; environment: string; url: string }) => void
  saving: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  const validUrl = isValidManualDeploymentUrl(form.url)
  const canSave = !saving && Boolean(form.projectId) && Boolean(form.environment.trim()) && validUrl
  return (
    <DeploymentModalShell
      title="添加部署（自动识别 Jenkins / 云效地址）"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={!canSave} onClick={onSubmit}>
            {saving ? '保存中...' : '保存部署'}
          </Button>
        </>
      }
    >
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">所属项目</label>
        <T3Select
          value={form.projectId}
          onValueChange={(projectId) => onChange({ ...form, projectId })}
          variant="default"
          searchable
          className="w-full"
          options={projects.map((p) => ({
            value: p.id,
            label: p.name,
            description: p.repository
          }))}
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">部署环境</label>
        <input
          value={form.environment}
          maxLength={80}
          placeholder="例如 dev、test、pre、prod"
          onChange={(e) => onChange({ ...form, environment: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">流水线完整地址</label>
        <input
          value={form.url}
          maxLength={2000}
          placeholder="粘贴 Jenkins 任务地址或 https://flow.aliyun.com/pipelines/.../current"
          onChange={(e) => onChange({ ...form, url: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
    </DeploymentModalShell>
  )
}

export function JenkinsBindingModal({
  projects,
  jobs,
  jobsLoading,
  form,
  onChange,
  onRefreshJobs,
  saving,
  onClose,
  onSubmit
}: {
  projects: DeploymentProject[]
  jobs: JenkinsJob[]
  jobsLoading: boolean
  form: { id: string; projectId: string; environment: string; jobFullName: string }
  onChange: (next: {
    id: string
    projectId: string
    environment: string
    jobFullName: string
  }) => void
  onRefreshJobs: () => void
  saving: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  const canSave =
    !saving &&
    Boolean(form.projectId) &&
    Boolean(form.environment.trim()) &&
    Boolean(form.jobFullName)
  return (
    <DeploymentModalShell
      title={form.id ? '编辑 Jenkins 流水线关联' : '从 Jenkins 选择任务关联'}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={!canSave} onClick={onSubmit}>
            {saving ? '保存中...' : '保存关联'}
          </Button>
        </>
      }
    >
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">项目</label>
        <T3Select
          value={form.projectId}
          onValueChange={(projectId) => onChange({ ...form, projectId })}
          variant="default"
          searchable
          className="w-full"
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">环境名称</label>
        <input
          value={form.environment}
          maxLength={80}
          placeholder="例如 test、pre、prod"
          onChange={(e) => onChange({ ...form, environment: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">Jenkins 任务</label>
        <div className="flex items-center gap-2">
          <T3Select
            value={form.jobFullName}
            onValueChange={(jobFullName) => onChange({ ...form, jobFullName })}
            variant="default"
            searchable
            placeholder={jobsLoading ? '正在加载任务列表...' : '搜索并选择 Jenkins 任务'}
            className="min-w-0 flex-1"
            options={jobs.map((job) => ({
              value: job.fullName,
              label: job.fullName,
              badge: job.parameters.length ? `${job.parameters.length}参` : undefined
            }))}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-2xs"
            disabled={jobsLoading}
            onClick={onRefreshJobs}
          >
            <RefreshCw className={cn('size-3', jobsLoading && 'animate-spin')} />
            刷新
          </Button>
        </div>
      </div>
    </DeploymentModalShell>
  )
}

export function JenkinsSettingsModal({
  configured,
  form,
  onChange,
  saving,
  onClose,
  onSubmit
}: {
  configured: boolean
  form: { baseUrl: string; username: string; token: string }
  onChange: (next: { baseUrl: string; username: string; token: string }) => void
  saving: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  const canSave =
    !saving &&
    Boolean(form.baseUrl.trim()) &&
    Boolean(form.username.trim()) &&
    (configured || Boolean(form.token.trim()))
  return (
    <DeploymentModalShell
      title="Jenkins 连接设置"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={!canSave} onClick={onSubmit}>
            {saving ? '保存中...' : '保存连接'}
          </Button>
        </>
      }
    >
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">Jenkins 地址</label>
        <input
          value={form.baseUrl}
          placeholder="https://jenkins.example.com"
          onChange={(e) => onChange({ ...form, baseUrl: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">用户名</label>
        <input
          value={form.username}
          onChange={(e) => onChange({ ...form, username: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">API Token</label>
        <input
          type="password"
          autoComplete="new-password"
          value={form.token}
          placeholder={configured ? '已保存 Token，留空保留原值' : '输入 Jenkins API Token'}
          onChange={(e) => onChange({ ...form, token: e.target.value })}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
        <p className="text-3xs text-muted-foreground">凭据仅保存在本机，页面不会回显明文 Token。</p>
      </div>
    </DeploymentModalShell>
  )
}

export function YunxiaoSettingsModal({
  configured,
  token,
  onChangeToken,
  saving,
  onClose,
  onSubmit
}: {
  configured: boolean
  token: string
  onChangeToken: (value: string) => void
  saving: boolean
  onClose: () => void
  onSubmit: () => void
}): React.JSX.Element {
  return (
    <DeploymentModalShell
      title="云效连接设置"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="button" size="sm" disabled={saving || !token.trim()} onClick={onSubmit}>
            {saving ? '保存中...' : '保存连接'}
          </Button>
        </>
      }
    >
      <div className="space-y-1">
        <label className="block text-xs font-medium text-foreground">云效个人访问令牌</label>
        <input
          type="password"
          autoComplete="new-password"
          value={token}
          placeholder={
            configured ? '已保存令牌，输入新令牌可更换' : '输入具有流水线读写权限的个人访问令牌'
          }
          onChange={(e) => onChangeToken(e.target.value)}
          className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
        <p className="text-3xs text-muted-foreground">令牌仅保存在本机，页面不会回显原值。</p>
      </div>
    </DeploymentModalShell>
  )
}
