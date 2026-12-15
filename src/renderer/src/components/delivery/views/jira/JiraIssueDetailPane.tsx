import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, MessageSquarePlus, RefreshCw, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../../lib/delivery-client'
import { launchOrcaAgentTask } from '../../lib/orca-bridge'
import {
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'

export type JiraListIssue = {
  key: string
  url: string
  summary: string
  description?: string
  status: string
  statusCategory: string
  issueType: string
  priority: string
  project: string
  projectName: string
  assignee: string
  reporter?: string
  fixVersions?: string[]
  startDate?: string | null
  endDate?: string | null
  dueDate?: string | null
  subtasks?: { key: string; summary?: string; status: string; statusCategory: string }[]
}

type LiveJiraDetail = {
  key: string
  updated: string
  status: string
  description?: string
  transitions?: { id: string; name: string; to?: string | { id: string; name: string } }[]
  comments?: { id: string; author: string; body: string; created: string }[]
  permissions?: Record<string, boolean>
}

export function JiraIssueDetailPane({
  issue,
  onMutated
}: {
  issue: JiraListIssue
  onMutated: () => Promise<void>
}): React.JSX.Element {
  const [live, setLive] = useState<LiveJiraDetail | null>(null)
  const [loadingLive, setLoadingLive] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [busy, setBusy] = useState('')
  const loadSeqRef = useRef(0)

  const loadLive = useCallback(async () => {
    const seq = ++loadSeqRef.current
    setLoadingLive(true)
    try {
      const res = await deliveryGet<LiveJiraDetail>(
        `/api/jira/issues/${encodeURIComponent(issue.key)}`
      )
      if (seq === loadSeqRef.current) {
        setLive(res)
      }
    } catch {
      if (seq === loadSeqRef.current) {
        setLive(null)
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingLive(false)
      }
    }
  }, [issue.key])

  useEffect(() => {
    setLive(null)
    setCommentText('')
    void loadLive()
  }, [loadLive])

  const handleTransition = async (transitionId: string): Promise<void> => {
    if (!live || !transitionId) {
      return
    }
    setBusy('transition')
    try {
      await deliveryMutate(`/api/jira/issues/${encodeURIComponent(issue.key)}`, {
        body: {
          action: 'transition',
          updated: live.updated,
          values: { id: transitionId, fields: {} }
        },
        confirmed: true
      })
      toast.success('Jira 状态已流转')
      await loadLive()
      await onMutated()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '流转状态失败')
    } finally {
      setBusy('')
    }
  }

  const handleComment = async (): Promise<void> => {
    if (!live || !commentText.trim()) {
      return
    }
    setBusy('comment')
    try {
      await deliveryMutate(`/api/jira/issues/${encodeURIComponent(issue.key)}`, {
        body: { action: 'comment', updated: live.updated, values: { body: commentText.trim() } },
        confirmed: true
      })
      setCommentText('')
      toast.success('已发表 Jira 评论')
      await loadLive()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发表评论失败')
    } finally {
      setBusy('')
    }
  }

  const transitions = live?.transitions ?? []
  const comments = live?.comments ?? []

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-2xs font-semibold text-foreground">{issue.key}</span>
            <DeliveryStatusPill
              label={live?.status || issue.status}
              tone={
                issue.statusCategory === '完成' || issue.statusCategory === 'Done'
                  ? 'success'
                  : 'active'
              }
            />
            <span className="text-3xs text-muted-foreground">
              {issue.issueType} · {issue.priority}
            </span>
          </div>
          <h2 className="mt-1 text-[15px] font-semibold text-foreground">{issue.summary}</h2>
        </div>
        <div className="flex flex-wrap shrink-0 items-center gap-1.5">
          {transitions.length > 0 ? (
            <T3Select
              value=""
              placeholder="流转状态..."
              disabled={Boolean(busy)}
              align="end"
              onValueChange={(id) => void handleTransition(id)}
              className="w-[130px]"
              options={transitions.map((t) => {
                const targetName = typeof t.to === 'string' ? t.to : t.to?.name
                return {
                  value: t.id,
                  label: t.name,
                  description: targetName ? `→ ${targetName}` : undefined
                }
              })}
            />
          ) : null}
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1.5 text-2xs"
            onClick={() =>
              void launchOrcaAgentTask({
                name: issue.key.toLowerCase(),
                prompt: `实现 Jira 任务 ${issue.key}：${issue.summary}\n链接：${issue.url}\n\n${live?.description || issue.description || ''}`,
                jiraKey: issue.key,
                jiraTitle: issue.summary,
                jiraUrl: issue.url
              })
            }
          >
            <Sparkles className="size-3.5" />
            用 Agent 开工
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => void openDeliveryExternalUrl(issue.url)}
          >
            <ExternalLink className="size-3.5" />
            打开 Jira
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={loadingLive}
            title="刷新实时详情"
            onClick={() => void loadLive()}
          >
            <RefreshCw className={`size-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      <DeliverySectionCard title="任务元数据">
        <DeliveryKeyValueRow label="所属项目" value={issue.projectName} />
        <DeliveryKeyValueRow label="经办人" value={issue.assignee || '未指派'} />
        <DeliveryKeyValueRow
          label="排期"
          value={
            issue.startDate || issue.endDate
              ? `${issue.startDate || '?'} → ${issue.endDate || '?'}`
              : '未设置'
          }
          mono
        />
        <DeliveryKeyValueRow label="版本" value={issue.fixVersions?.join(', ') || '—'} mono />
      </DeliverySectionCard>

      {issue.subtasks && issue.subtasks.length > 0 ? (
        <DeliverySectionCard title="子任务" meta={`${issue.subtasks.length}`}>
          <div className="divide-y divide-border/60">
            {issue.subtasks.map((st) => (
              <div
                key={st.key}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-2xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono font-semibold text-foreground">{st.key}</span>
                  <span className="truncate text-foreground">{st.summary}</span>
                </div>
                <DeliveryStatusPill label={st.status} />
              </div>
            ))}
          </div>
        </DeliverySectionCard>
      ) : null}

      {live?.description || issue.description ? (
        <DeliverySectionCard title="详细描述">
          <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
            {live?.description || issue.description}
          </pre>
        </DeliverySectionCard>
      ) : null}

      {live ? (
        <DeliverySectionCard title="Jira 实时评论" meta={`${comments.length}`}>
          <div className="space-y-3 p-3.5">
            <div className="flex flex-col gap-2">
              <Textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="输入 Jira 评论内容..."
                className="min-h-[68px] text-xs md:text-xs"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 gap-1 text-2xs"
                  disabled={!commentText.trim() || busy === 'comment'}
                  onClick={() => void handleComment()}
                >
                  <MessageSquarePlus className="size-3.5" />
                  {busy === 'comment' ? '发布中...' : '发表评论'}
                </Button>
              </div>
            </div>
            {comments.length > 0 ? (
              <div className="divide-y divide-border/60 rounded-lg border border-border/70">
                {comments.slice(0, 10).map((c) => (
                  <div key={c.id} className="space-y-1 px-3 py-2.5">
                    <div className="flex items-center justify-between text-3xs text-muted-foreground">
                      <span className="font-medium text-foreground">{c.author}</span>
                      <span className="font-mono">
                        {c.created ? new Date(c.created).toLocaleString('zh-CN') : ''}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-2xs text-foreground/90">
                      {c.body}
                    </pre>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </DeliverySectionCard>
      ) : null}
    </div>
  )
}
