import React, { useCallback, useEffect, useState } from 'react'
import { Send, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'

type HandoffContext = {
  issue: {
    key: string
    summary: string
    status: { id: string; name: string }
    reporter: { id: string; name: string; active: boolean } | null
  }
  transitions: { id: string; name: string; to: { id: string; name: string } }[]
  runId: string
  draft?: { draft: { cause: string; impact: string; suggestion: string; conclusion: string } }
}

export function JiraFixHandoffModal({
  recordId,
  onClose,
  onDone
}: {
  recordId: string
  onClose: () => void
  onDone: () => Promise<void>
}): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [ctx, setCtx] = useState<HandoffContext | null>(null)
  const [cause, setCause] = useState('')
  const [impact, setImpact] = useState('')
  const [suggestion, setSuggestion] = useState('')
  const [conclusion, setConclusion] = useState('')
  const [feedback, setFeedback] = useState('')
  const [transitionId, setTransitionId] = useState('')
  const [generating, setGenerating] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const loadContext = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<HandoffContext>(
        `/api/agent-runtimes/jira-fix/${encodeURIComponent(recordId)}/handoff`
      )
      setCtx(res)
      if (res.draft?.draft) {
        setCause(res.draft.draft.cause || '')
        setImpact(res.draft.draft.impact || '')
        setSuggestion(res.draft.draft.suggestion || '')
        setConclusion(res.draft.draft.conclusion || '')
      }
      const preferred =
        res.transitions.find((t) => /测试|验证|待测/.test(t.to.name)) || res.transitions[0]
      setTransitionId(preferred?.id || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取交接上下文失败')
    } finally {
      setLoading(false)
    }
  }, [recordId])

  useEffect(() => {
    void loadContext()
  }, [loadContext])

  const handleGenerate = async (): Promise<void> => {
    if (!ctx?.runId) {
      return
    }
    setGenerating(true)
    try {
      const draft: Record<string, string> = {}
      if (cause.trim()) {
        draft.cause = cause.trim()
      }
      if (impact.trim()) {
        draft.impact = impact.trim()
      }
      if (suggestion.trim()) {
        draft.suggestion = suggestion.trim()
      }
      if (conclusion.trim()) {
        draft.conclusion = conclusion.trim()
      }
      const res = await deliveryMutate<{
        cause: string
        impact: string
        suggestion: string
        conclusion: string
      }>(`/api/agent-runtimes/jira-fix/${encodeURIComponent(recordId)}/handoff/draft`, {
        body: {
          runId: ctx.runId,
          draft,
          feedback: feedback.trim(),
          authorization: 'generate-jira-comment'
        },
        confirmed: true,
        timeoutMs: 120_000
      })
      setCause(res.cause || '')
      setImpact(res.impact || '')
      setSuggestion(res.suggestion || '')
      setConclusion(res.conclusion || '')
      toast.success('已生成四段 Jira 交接草稿')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '生成交接草稿失败')
    } finally {
      setGenerating(false)
    }
  }

  const handleSubmit = async (): Promise<void> => {
    if (!ctx) {
      return
    }
    const targetTrans = ctx.transitions.find((t) => t.id === transitionId)
    const targetStatusId = targetTrans?.to.id || ctx.issue.status.id
    const reporterId = ctx.issue.reporter?.id || ''
    if (!reporterId) {
      toast.error('该 Jira 事项缺少有效报告人，请前往 Jira 手动指派')
      return
    }
    if (!window.confirm(`确认向 ${ctx.issue.key} 写入交接评论、流转状态并指派给报告人？`)) {
      return
    }
    setSubmitting(true)
    try {
      const res = await deliveryMutate<{ status?: string; error?: string }>(
        `/api/agent-runtimes/jira-fix/${encodeURIComponent(recordId)}/handoff`,
        {
          body: {
            runId: ctx.runId,
            transitionId: transitionId || '',
            targetStatusId,
            reporterId,
            cause: cause.trim(),
            impact: impact.trim(),
            suggestion: suggestion.trim(),
            conclusion: conclusion.trim(),
            authorization: 'comment-transition-assign-reporter'
          },
          confirmed: true,
          timeoutMs: 60_000
        }
      )
      if (res?.status === 'failed') {
        toast.error(res.error || '提交交接失败')
        await onDone()
        return
      }
      if (res?.status === 'uncertain') {
        toast.warning(res.error || '交接写入状态不确定，请到 Jira 核对后再处理')
        await onDone()
        return
      }
      toast.success(`已完成 ${ctx.issue.key} Jira 交接`)
      await onDone()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '提交交接失败')
    } finally {
      setSubmitting(false)
    }
  }

  const canSubmit =
    Boolean(ctx) &&
    !submitting &&
    Boolean(cause.trim()) &&
    Boolean(impact.trim()) &&
    Boolean(suggestion.trim()) &&
    Boolean(conclusion.trim())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[86vh] w-full max-w-[660px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">
            Jira 修复交接 · {ctx?.issue.key || recordId.slice(0, 8)}
          </h3>
          <button
            type="button"
            disabled={submitting || generating}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <p className="py-8 text-center text-2xs text-muted-foreground">正在加载交接上下文...</p>
          ) : !ctx ? (
            <p className="py-8 text-center text-2xs text-destructive">无法读取交接上下文</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-2xs">
                <span>
                  当前状态：<strong>{ctx.issue.status.name}</strong> · 报告人：
                  <strong>{ctx.issue.reporter?.name || '无'}</strong>
                </span>
                {ctx.transitions.length > 0 ? (
                  <T3Select
                    value={transitionId}
                    onValueChange={setTransitionId}
                    align="end"
                    className="w-[180px]"
                    options={ctx.transitions.map((t) => ({
                      value: t.id,
                      label: `${t.name} → ${t.to.name}`
                    }))}
                  />
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="可选补充要求给 AI（如强调某验证步骤）..."
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 gap-1 text-2xs"
                  disabled={generating || submitting}
                  onClick={() => void handleGenerate()}
                >
                  <Sparkles className="size-3.5" />
                  {generating ? '生成中...' : 'AI 生成/重写四段草稿'}
                </Button>
              </div>

              {(
                [
                  ['问题原因', cause, setCause],
                  ['影响范围', impact, setImpact],
                  ['测试建议', suggestion, setSuggestion],
                  ['自测结论', conclusion, setConclusion]
                ] as const
              ).map(([label, val, setter]) => (
                <div key={label} className="space-y-1">
                  <label className="block text-xs font-medium text-foreground">{label} *</label>
                  <Textarea
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="min-h-[64px] text-xs md:text-xs"
                    placeholder={`填写${label}...`}
                  />
                </div>
              ))}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={onClose}>
            关闭
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1 text-2xs"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
          >
            <Send className="size-3.5" />
            {submitting ? '交接提交中...' : '确认评论并提测交接'}
          </Button>
        </div>
      </div>
    </div>
  )
}
