import React, { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { launchOrcaAgentTask } from '../lib/orca-bridge'
import { DeliverySectionCard } from '../components/DeliveryPrimitives'

export function RequirementCreateForm({
  onCancel,
  onDone
}: {
  onCancel: () => void
  onDone: () => void
}): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [issueKey, setIssueKey] = useState('')
  const [prdUrl, setPrdUrl] = useState('')
  const [repoPath, setRepoPath] = useState('')
  const [requirement, setRequirement] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (): Promise<void> => {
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
        repoPath: repoPath.trim() || undefined,
        jiraKey: issueKey.trim() || undefined,
        jiraTitle: title.trim() || undefined
      })
      onDone()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DeliverySectionCard
      title="新建需求开发（直连隔离 Worktree + Agent）"
      className="mx-auto max-w-2xl"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-3xs font-medium text-muted-foreground">需求标题</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：统一管理平台接入多语言模块"
              className="h-8 text-2xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-3xs font-medium text-muted-foreground">Jira Key（可选）</label>
            <Input
              value={issueKey}
              onChange={(e) => setIssueKey(e.target.value)}
              placeholder="例如：APEX-797"
              className="h-8 font-mono text-2xs"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-3xs font-medium text-muted-foreground">
              PRD / Confluence 链接（可选）
            </label>
            <Input
              value={prdUrl}
              onChange={(e) => setPrdUrl(e.target.value)}
              placeholder="https://confluence..."
              className="h-8 text-2xs"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-3xs font-medium text-muted-foreground">
              本地仓库路径（可选）
            </label>
            <Input
              value={repoPath}
              onChange={(e) => setRepoPath(e.target.value)}
              placeholder="/Users/lzr/Desktop/工作/..."
              className="h-8 font-mono text-2xs"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-3xs font-medium text-muted-foreground">
            需求范围、验收条件与技术约束
          </label>
          <Textarea
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
            placeholder="填写需求范围、接口契约、测试验收标准..."
            className="min-h-[140px] text-[13px]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={submitting}
            onClick={() => void handleSubmit()}
          >
            <Sparkles className="size-3.5" />
            创建隔离 Worktree 并启动开发
          </Button>
        </div>
      </div>
    </DeliverySectionCard>
  )
}
