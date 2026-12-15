import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Bug, ExternalLink, FileText, FolderOpen, Layers, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  deliveryGet,
  deliveryMutate,
  openDeliveryExternalUrl,
  openDeliveryLocalPath
} from '../lib/delivery-client'
import { openProjectInOrcaWorkspace } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import { JiraFixHandoffModal } from './jira/JiraFixHandoffModal'
import { JiraFixResolveBanner, type ResolvedJiraFix } from './jira/JiraFixResolveBanner'

type JiraFixRecord = {
  id: string
  workspacePath?: string
  headSha?: string
  runId?: string
  error?: string
  status?: string
  runStatus?: string
  createdAt?: string
  issue?: {
    key: string
    url?: string
    summary: string
    status?: string
    priority?: string
    projectName?: string
    assignee?: string
    description?: string
  }
  input?: {
    issueKey?: string
    repository?: string
    parentDirectory?: string
    baseBranch?: string
    branch?: string
    notes?: string
  }
}

function statusPillTone(status: string): 'success' | 'danger' | 'warning' | 'active' {
  if (status === 'completed') {
    return 'success'
  }
  if (status === 'failed') {
    return 'danger'
  }
  if (status === 'uncertain') {
    return 'warning'
  }
  return 'active'
}

export function JiraFixView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [records, setRecords] = useState<JiraFixRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [issueInput, setIssueInput] = useState('')
  const [resolving, setResolving] = useState(false)
  const [resolved, setResolved] = useState<ResolvedJiraFix | null>(null)
  const [selectedRepo, setSelectedRepo] = useState('')
  const [baseBranch, setBaseBranch] = useState('master')
  const [fixBranch, setFixBranch] = useState('')
  const [startingFix, setStartingFix] = useState(false)
  const [handoffRecordId, setHandoffRecordId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ records?: JiraFixRecord[] }>('/api/agent-runtimes/jira-fix')
      const list = res.records ?? []
      setRecords(list)
      setSelectedId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0]?.id || ''))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Jira 修复记录失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const selected = useMemo(
    () => records.find((r) => r.id === selectedId) ?? records[0] ?? null,
    [records, selectedId]
  )

  const allResolvedRepos = useMemo(() => {
    if (!resolved) {
      return []
    }
    const list = [...(resolved.candidates ?? []), ...(resolved.projects ?? [])]
    return [...new Map(list.map((p) => [p.repository, p])).values()]
  }, [resolved])

  const handleResolve = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    const key = issueInput.trim()
    if (!key || resolving) {
      return
    }
    setResolving(true)
    try {
      const data = await deliveryMutate<ResolvedJiraFix>('/api/agent-runtimes/jira-fix/resolve', {
        body: { issueKey: key },
        confirmed: true
      })
      setResolved(data)
      const first = data.candidates?.[0] ?? data.projects?.[0]
      setSelectedRepo(first?.repository || '')
      setBaseBranch(first?.baseBranch || 'master')
      setFixBranch(`feature/${(data.issue?.key || key).toLowerCase()}`)
      toast.success(`已解析 Jira 缺陷：${data.issue?.key || key}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '解析 Jira 失败')
    } finally {
      setResolving(false)
    }
  }

  const handleStartPersistedFix = async (): Promise<void> => {
    if (!resolved?.issue || startingFix) {
      return
    }
    const proj = allResolvedRepos.find((p) => p.repository === selectedRepo)
    if (!proj) {
      toast.error('请先选择目标代码仓库')
      return
    }
    setStartingFix(true)
    try {
      const rec = await deliveryMutate<JiraFixRecord>('/api/agent-runtimes/jira-fix', {
        body: {
          requestId: createNonSecureContextUuid(),
          authorization: 'clone-and-fix-jira',
          input: {
            issueKey: resolved.issue.key,
            repository: proj.repository,
            parentDirectory: proj.parentDirectory,
            baseBranch: baseBranch.trim() || proj.baseBranch || 'master',
            branch: fixBranch.trim() || `feature/${resolved.issue.key.toLowerCase()}`,
            notes: '',
            rememberProject: true
          }
        },
        confirmed: true
      })
      toast.success(`已创建修复台账并启动隔离工作区修复：${resolved.issue.key}`)
      setResolved(null)
      await load()
      if (rec?.id) {
        setSelectedId(rec.id)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发起 Jira 修复失败')
    } finally {
      setStartingFix(false)
    }
  }

  const handleReconcile = async (rec: JiraFixRecord): Promise<void> => {
    if (rec.status !== 'uncertain') {
      toast.info('当前记录状态明确，无需人工核对')
      return
    }
    const started = window.confirm(
      '该修复记录启动结果待核对：\n点击「确定」标记为已启动，点击「取消」标记为未启动。'
    )
    try {
      await deliveryMutate(`/api/agent-runtimes/jira-fix/${encodeURIComponent(rec.id)}/reconcile`, {
        body: {
          outcome: started ? 'started' : 'not_started',
          ...(rec.runId ? { runId: rec.runId } : {}),
          note: '',
          authorization: 'reconcile-uncertain-jira-fix'
        },
        confirmed: true
      })
      toast.success('已完成状态核对')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '核对失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="Jira 缺陷修复"
        subtitle="输入 Jira Key 自动匹配仓库与基准分支，写入修复台账并支持四段评论提测交接"
        onRefresh={() => void load()}
        refreshing={loading}
      />

      <form
        onSubmit={(e) => void handleResolve(e)}
        className="flex flex-wrap items-center gap-2 border-b border-border bg-card/50 px-5 py-2.5"
      >
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={issueInput}
            onChange={(e) => setIssueInput(e.target.value)}
            placeholder="粘贴 Jira Key（如 TEST-4378 / APEX-797）或 Jira 链接..."
            className="h-8 pl-8 font-mono text-xs md:text-xs"
          />
        </div>
        <Button type="submit" size="sm" className="h-8 gap-1.5 text-2xs" disabled={resolving}>
          <Bug className="size-3.5" />
          {resolving ? '解析中...' : '解析缺陷'}
        </Button>
      </form>

      {resolved?.issue ? (
        <JiraFixResolveBanner
          resolved={resolved}
          repos={allResolvedRepos}
          selectedRepo={selectedRepo}
          baseBranch={baseBranch}
          fixBranch={fixBranch}
          starting={startingFix}
          onSelectRepo={(repo) => {
            setSelectedRepo(repo)
            const match = allResolvedRepos.find((p) => p.repository === repo)
            if (match?.baseBranch) {
              setBaseBranch(match.baseBranch)
            }
          }}
          onChangeBaseBranch={setBaseBranch}
          onChangeFixBranch={setFixBranch}
          onStartPersisted={() => void handleStartPersistedFix()}
        />
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
          <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
            修复工作区记录 ({records.length})
          </div>
          <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {loading && records.length === 0 ? (
              <DeliveryEmpty loading title="加载修复记录..." />
            ) : records.length === 0 ? (
              <DeliveryEmpty title="暂无 Jira 修复记录" />
            ) : (
              records.map((rec) => {
                const effStatus = rec.runStatus || rec.status || 'started'
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedId(rec.id)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors',
                      selected?.id === rec.id ? 'bg-accent' : 'hover:bg-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-2xs font-semibold text-foreground">
                        {rec.issue?.key || rec.input?.issueKey || rec.id.slice(0, 8)}
                      </span>
                      <DeliveryStatusPill label={effStatus} tone={statusPillTone(effStatus)} />
                    </div>
                    <p className="line-clamp-2 text-[13px] text-foreground">
                      {rec.issue?.summary || '无标题'}
                    </p>
                    <p className="truncate font-mono text-3xs text-muted-foreground">
                      {rec.input?.branch || rec.workspacePath?.split('/').pop()}
                    </p>
                  </button>
                )
              })
            )}
          </div>
        </div>

        <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
          {!selected ? (
            <DeliveryEmpty title="选择一条缺陷修复记录查看详情" />
          ) : (
            <div className="mx-auto flex max-w-4xl flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-2xs font-semibold text-foreground">
                      {selected.issue?.key || selected.input?.issueKey}
                    </span>
                    <DeliveryStatusPill
                      label={selected.runStatus || selected.status || 'started'}
                      tone={statusPillTone(selected.runStatus || selected.status || 'started')}
                    />
                  </div>
                  <h2 className="mt-1 text-[15px] font-semibold text-foreground">
                    {selected.issue?.summary}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.workspacePath ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      onClick={() =>
                        void openProjectInOrcaWorkspace(
                          selected.workspacePath!,
                          selected.issue?.key
                        )
                      }
                    >
                      <Layers className="size-3.5" />
                      打开 Worktree
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => setHandoffRecordId(selected.id)}
                  >
                    <FileText className="size-3.5" />
                    提测交接 / 写评论
                  </Button>
                  {selected.status === 'uncertain' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 border-amber-500/40 text-2xs text-amber-700 dark:text-amber-400"
                      onClick={() => void handleReconcile(selected)}
                    >
                      <RefreshCw className="size-3.5" />
                      核对待确认状态
                    </Button>
                  ) : null}
                  {selected.workspacePath ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="在 Finder 中打开工作区"
                      onClick={() => void openDeliveryLocalPath(selected.workspacePath!)}
                    >
                      <FolderOpen className="size-3.5" />
                    </Button>
                  ) : null}
                  {selected.issue?.url ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="在浏览器打开 Jira"
                      onClick={() => void openDeliveryExternalUrl(selected.issue!.url!)}
                    >
                      <ExternalLink className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>

              <DeliverySectionCard title="修复工作区信息">
                <DeliveryKeyValueRow
                  label="独立工作区"
                  value={selected.workspacePath || '—'}
                  mono
                />
                <DeliveryKeyValueRow
                  label="代码仓库"
                  value={selected.input?.repository || '—'}
                  mono
                />
                <DeliveryKeyValueRow
                  label="分支 / 基准"
                  value={`${selected.input?.branch || '—'} ← ${selected.input?.baseBranch || '—'}`}
                  mono
                />
                <DeliveryKeyValueRow label="Head SHA" value={selected.headSha || '—'} mono />
              </DeliverySectionCard>

              {selected.issue?.description ? (
                <DeliverySectionCard title="缺陷描述">
                  <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
                    {selected.issue.description}
                  </pre>
                </DeliverySectionCard>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {handoffRecordId ? (
        <JiraFixHandoffModal
          recordId={handoffRecordId}
          onClose={() => setHandoffRecordId(null)}
          onDone={load}
        />
      ) : null}
    </div>
  )
}
