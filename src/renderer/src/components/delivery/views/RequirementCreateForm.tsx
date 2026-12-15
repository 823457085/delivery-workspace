import React, { useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { launchOrcaAgentTask } from '../lib/orca-bridge'
import { DeliverySectionCard } from '../components/DeliveryPrimitives'

type LocalProjectOption = {
  path: string
  rootPath?: string
  displayName?: string
  folderName: string
  remoteUrl?: string
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export function RequirementCreateForm({
  onCancel,
  onDone
}: {
  onCancel: () => void
  onDone: (createdId?: string) => void
}): React.JSX.Element {
  const [projects, setProjects] = useState<LocalProjectOption[]>([])
  const [title, setTitle] = useState('')
  const [issueKey, setIssueKey] = useState('')
  const [project, setProject] = useState('')
  const [fixVersion, setFixVersion] = useState('')
  const [assignee, setAssignee] = useState('')
  const [startDate, setStartDate] = useState(todayIso())
  const [endDate, setEndDate] = useState(todayIso())
  const [prdUrl, setPrdUrl] = useState('')
  const [confluenceParentUrl, setConfluenceParentUrl] = useState('')
  const [repository, setRepository] = useState('')
  const [parentDirectory, setParentDirectory] = useState('')
  const [branch, setBranch] = useState('feature/')
  const [requirement, setRequirement] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    void deliveryGet<{ projects?: LocalProjectOption[] }>('/api/source/projects')
      .then((res) => {
        const list = (res.projects ?? []).filter((p) => Boolean(p.remoteUrl))
        setProjects(list)
        if (list[0]) {
          setRepository((prev) => prev || list[0]!.remoteUrl || '')
          setParentDirectory(
            (prev) => prev || list[0]!.rootPath || list[0]!.path.split('/').slice(0, -1).join('/')
          )
        }
      })
      .catch(() => {})
  }, [])

  const handleCreatePersisted = async (): Promise<void> => {
    if (!title.trim()) {
      toast.error('请填写需求标题')
      return
    }
    if (!/^feature\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch.trim())) {
      toast.error('分支名必须以 feature/ 开头（如 feature/apex-101）')
      return
    }
    setSubmitting(true)
    try {
      const rec = await deliveryMutate<{ id?: string; status?: string; error?: string }>(
        '/api/agent-runtimes/requirement-development',
        {
          body: {
            requestId: createNonSecureContextUuid(),
            authorization: 'create-jira-design-transition-and-develop',
            input: {
              title: title.trim(),
              issueKey: issueKey.trim(),
              prdUrl: prdUrl.trim(),
              requirement: requirement.trim(),
              project: project.trim(),
              fixVersion: fixVersion.trim(),
              assignee: assignee.trim(),
              startDate,
              endDate,
              repository: repository.trim(),
              parentDirectory: parentDirectory.trim(),
              branch: branch.trim(),
              confluenceParentUrl: confluenceParentUrl.trim()
            }
          },
          confirmed: true,
          timeoutMs: 150_000
        }
      )
      if (rec?.status === 'failed') {
        toast.error(rec.error || '创建需求开发台账失败')
        return
      }
      if (rec?.status === 'uncertain') {
        toast.warning(rec.error || '需求开发启动结果待核对，请检查已创建目录和会话')
        onDone(rec.id)
        return
      }
      toast.success('已创建需求开发台账并启动隔离工作区开发')
      onDone(rec?.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发起需求开发失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleQuickLocalAgent = async (): Promise<void> => {
    if (!title.trim() && !requirement.trim()) {
      toast.error('请填写需求标题或描述')
      return
    }
    setSubmitting(true)
    try {
      await launchOrcaAgentTask({
        name: (issueKey.trim() || title.trim() || 'requirement').toLowerCase(),
        prompt: [
          title.trim() ? `需求：${title.trim()}` : '',
          issueKey.trim() ? `Jira：${issueKey.trim()}` : '',
          prdUrl.trim() ? `PRD：${prdUrl.trim()}` : '',
          requirement.trim()
        ]
          .filter(Boolean)
          .join('\n\n'),
        jiraKey: issueKey.trim() || undefined,
        jiraTitle: title.trim() || undefined
      })
      onDone()
    } finally {
      setSubmitting(false)
    }
  }

  const uniqueRepositories = useMemo(() => {
    const byRemote = new Map<string, { option: LocalProjectOption; count: number }>()
    for (const proj of projects) {
      const remote = (proj.remoteUrl || '').trim()
      if (!remote) {
        continue
      }
      const existing = byRemote.get(remote)
      if (existing) {
        existing.count += 1
      } else {
        byRemote.set(remote, { option: proj, count: 1 })
      }
    }
    return [...byRemote.values()]
  }, [projects])

  return (
    <DeliverySectionCard
      title="发起阶段化需求开发（自动入台账 + 创建隔离 feature 分支）"
      className="mx-auto max-w-3xl"
    >
      <div className="flex flex-col gap-3.5 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">需求标题 *</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：统一管理平台接入多语言模块"
              className="h-8 text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">
              Jira Key（无 Jira 时填下方项目 Key）
            </label>
            <Input
              value={issueKey}
              onChange={(e) => setIssueKey(e.target.value)}
              placeholder="例如：APEX-797"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">目标 Jira 项目 Key</label>
            <Input
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="如 APEX"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">计划开始日期 *</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">计划结束日期 *</label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">选择已有代码仓库</label>
            <T3Select
              value={
                uniqueRepositories.some((item) => item.option.remoteUrl === repository)
                  ? repository
                  : ''
              }
              onValueChange={(remote) => {
                setRepository(remote)
                const match = uniqueRepositories.find(
                  (item) => item.option.remoteUrl === remote
                )?.option
                if (match) {
                  setParentDirectory(match.rootPath || match.path.split('/').slice(0, -1).join('/'))
                }
              }}
              variant="default"
              searchable
              placeholder="选择本地已扫描仓库..."
              className="w-full"
              options={uniqueRepositories.map(({ option: p, count }) => ({
                value: p.remoteUrl!,
                label: p.displayName || p.folderName,
                description: p.remoteUrl,
                badge: count > 1 ? `${count} 目录` : undefined
              }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">
              开发分支（feature/ 开头）*
            </label>
            <Input
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="feature/apex-797"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">
              仓库地址 (HTTPS/SSH) *
            </label>
            <Input
              value={repository}
              onChange={(e) => setRepository(e.target.value)}
              placeholder="https://codeup.aliyun.com/..."
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">本地保存父目录 *</label>
            <Input
              value={parentDirectory}
              onChange={(e) => setParentDirectory(e.target.value)}
              placeholder="/Users/lzr/Desktop/工作"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">PRD 链接（可选）</label>
            <Input
              value={prdUrl}
              onChange={(e) => setPrdUrl(e.target.value)}
              placeholder="https://confluence..."
              className="h-8 text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">
              Confluence 方案父目录（可选）
            </label>
            <Input
              value={confluenceParentUrl}
              onChange={(e) => setConfluenceParentUrl(e.target.value)}
              placeholder="https://confluence..."
              className="h-8 text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">修复版本（可选）</label>
            <Input
              value={fixVersion}
              onChange={(e) => setFixVersion(e.target.value)}
              placeholder="例如：v2.4.0"
              className="h-8 text-xs md:text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-2xs font-medium text-muted-foreground">经办人（可选）</label>
            <Input
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="例如：zhangsan"
              className="h-8 text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-2xs font-medium text-muted-foreground">
            需求范围、验收条件与技术约束
          </label>
          <Textarea
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
            placeholder="填写需求范围、接口契约、测试验收标准..."
            className="min-h-[110px] text-xs leading-relaxed md:text-xs"
          />
        </div>

        <div className="mt-1 flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3.5">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => void handleQuickLocalAgent()}
          >
            仅本地会话速开
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={submitting}
            onClick={() => void handleCreatePersisted()}
          >
            <Sparkles className="size-3.5" />
            {submitting ? '创建中...' : '创建需求台账并启动开发'}
          </Button>
        </div>
      </div>
    </DeliverySectionCard>
  )
}
