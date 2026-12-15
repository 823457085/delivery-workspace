import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { DeploymentLogToolbar } from './DeploymentLogToolbar'
import { DeploymentRunHistoryList } from './DeploymentRunHistoryList'
import {
  DEPLOYMENT_STATUS_LABELS,
  isRunPollable,
  parseStructuredLogLines,
  statusTone,
  stripAnsiCodes,
  type DeploymentLog,
  type DeploymentRun
} from './deployments-types'

export function DeploymentRunConsole({
  projectName,
  runs,
  selectedRun,
  onSelectRun,
  onRunUpdated,
  onRefreshDashboard
}: {
  projectName: string
  runs: DeploymentRun[]
  selectedRun: DeploymentRun | null
  onSelectRun: (run: DeploymentRun) => void
  onRunUpdated: (run: DeploymentRun) => void
  onRefreshDashboard: () => Promise<void>
}): React.JSX.Element {
  const [logText, setLogText] = useState('')
  const [logTruncated, setLogTruncated] = useState(false)
  const [logError, setLogError] = useState('')
  const [logMore, setLogMore] = useState(true)
  const [logLoading, setLogLoading] = useState(false)
  const [manualRefreshing, setManualRefreshing] = useState(false)
  const [followLog, setFollowLog] = useState(true)
  const [logJobId, setLogJobId] = useState('')
  const [logKeyword, setLogKeyword] = useState('')
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'issues'>('all')
  const [copiedLog, setCopiedLog] = useState(false)
  const [resolving, setResolving] = useState(false)

  const logOffsetRef = useRef(0)
  const logJobIdRef = useRef('')
  const logBusyRef = useRef(false)
  const versionRef = useRef(0)
  const logBoxRef = useRef<HTMLDivElement>(null)
  const selectedRunRef = useRef<DeploymentRun | null>(selectedRun)
  selectedRunRef.current = selectedRun
  const onRunUpdatedRef = useRef(onRunUpdated)
  onRunUpdatedRef.current = onRunUpdated
  const followLogRef = useRef(followLog)
  followLogRef.current = followLog
  const selectedRunId = selectedRun?.id ?? ''

  const logJobs = useMemo(
    () => (selectedRun?.steps ?? []).filter((step) => Boolean(step.jobId)),
    [selectedRun?.steps]
  )
  const parsedLog = useMemo(
    () => parseStructuredLogLines(logText, { keyword: logKeyword, levelFilter: logLevelFilter }),
    [logText, logKeyword, logLevelFilter]
  )

  const scrollLogToBottom = useCallback(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight
    }
  }, [])

  const readRunLog = useCallback(
    async (manual = false) => {
      const current = selectedRunRef.current
      if (!current || logBusyRef.current) {
        return
      }
      if (manual) {
        setManualRefreshing(true)
      }
      const version = versionRef.current
      const runId = current.id
      const isCloud = current.provider === 'yunxiao'
      logBusyRef.current = true
      try {
        const prefix = isCloud ? '/api/deployments/yunxiao' : '/api/deployments'
        const updated = await deliveryGet<DeploymentRun>(
          `${prefix}/runs/${encodeURIComponent(runId)}`
        )
        if (version !== versionRef.current) {
          return
        }
        onRunUpdatedRef.current(updated)
        const stepsWithJob = (updated.steps ?? []).filter((s) => Boolean(s.jobId))
        let activeJobId = logJobIdRef.current
        if (isCloud && !stepsWithJob.some((s) => s.jobId === activeJobId)) {
          activeJobId =
            stepsWithJob.find((s) => ['RUNNING', 'RUNNABLE'].includes(s.status))?.jobId ||
            stepsWithJob[0]?.jobId ||
            ''
          logJobIdRef.current = activeJobId
          setLogJobId(activeJobId)
          logOffsetRef.current = 0
          setLogText('')
        }
        if (isCloud && !activeJobId) {
          setLogMore(isRunPollable(updated))
          setLogError('')
          return
        }
        const query = isCloud
          ? `start=${logOffsetRef.current}&jobId=${encodeURIComponent(activeJobId)}`
          : `start=${logOffsetRef.current}`
        const log = await deliveryGet<DeploymentLog>(
          `${prefix}/runs/${encodeURIComponent(runId)}/log?${query}`
        )
        if (version !== versionRef.current) {
          return
        }
        if (log.text) {
          setLogText((prev) => {
            const next = prev + log.text
            const bytes = new TextEncoder().encode(next)
            if (bytes.byteLength > 1_048_576) {
              setLogTruncated(true)
              return new TextDecoder().decode(bytes.slice(-1_048_576))
            }
            return next
          })
        }
        logOffsetRef.current = log.nextOffset
        setLogMore(log.moreData)
        setLogError('')
        if (followLogRef.current) {
          requestAnimationFrame(scrollLogToBottom)
        }
      } catch (error) {
        if (version === versionRef.current) {
          setLogError(error instanceof Error ? error.message : '日志读取失败')
        }
      } finally {
        logBusyRef.current = false
        setLogLoading(false)
        setManualRefreshing(false)
      }
    },
    [scrollLogToBottom]
  )

  useEffect(() => {
    versionRef.current += 1
    logOffsetRef.current = 0
    logJobIdRef.current = ''
    setLogJobId('')
    setLogText('')
    setLogTruncated(false)
    setLogError('')
    setLogMore(true)
    setLogKeyword('')
    setLogLevelFilter('all')
    if (selectedRunId) {
      setLogLoading(true)
      void readRunLog()
    } else {
      setLogLoading(false)
    }
  }, [selectedRunId, readRunLog])

  useEffect(() => {
    if (!selectedRun || (!isRunPollable(selectedRun) && !logMore)) {
      return
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void readRunLog()
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [selectedRun, logMore, readRunLog])

  const handleChangeLogJob = (jobId: string): void => {
    versionRef.current += 1
    logJobIdRef.current = jobId
    setLogJobId(jobId)
    logOffsetRef.current = 0
    setLogText('')
    setLogTruncated(false)
    setLogError('')
    setLogMore(true)
    setLogLoading(true)
    void readRunLog()
  }

  const handleCopyLog = async (): Promise<void> => {
    const clean = stripAnsiCodes(logText)
    if (!clean) {
      return
    }
    try {
      await navigator.clipboard.writeText(clean)
      setCopiedLog(true)
      window.setTimeout(() => setCopiedLog(false), 1500)
      toast.success('已复制构建日志')
    } catch {
      toast.error('剪贴板写入失败')
    }
  }

  const handleDownloadLog = (): void => {
    const clean = stripAnsiCodes(logText)
    if (!clean.trim()) {
      return
    }
    const blob = new Blob([clean], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${`${projectName || 'deploy'}-${selectedRun?.environment || 'log'}`.replace(
      /[^A-Za-z0-9\u4e00-\u9fa5_-]+/g,
      '-'
    )}.log`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleResolveStuck = async (): Promise<void> => {
    if (!selectedRun || resolving) {
      return
    }
    const platform = selectedRun.provider === 'yunxiao' ? '云效' : 'Jenkins'
    if (
      !window.confirm(
        `请先在 ${platform} 确认「${selectedRun.environment} · ${selectedRun.jobFullName}」已不再运行。\n此操作仅更新本地状态以解除环境部署锁定。`
      )
    ) {
      return
    }
    setResolving(true)
    try {
      const endpoint =
        selectedRun.provider === 'yunxiao'
          ? '/api/deployments/yunxiao/runs/resolve'
          : '/api/deployments/runs/resolve'
      const updated = await deliveryMutate<DeploymentRun>(endpoint, {
        body: { id: selectedRun.id, resolution: 'cancelled' },
        confirmed: true
      })
      onRunUpdated(updated)
      toast.success('已标记该部署记录为已结束')
      await onRefreshDashboard()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '操作失败')
    } finally {
      setResolving(false)
    }
  }

  return (
    <div className="grid min-h-[300px] grid-cols-1 overflow-hidden rounded-lg border border-border bg-card lg:grid-cols-[220px_minmax(0,1fr)]">
      <DeploymentRunHistoryList
        runs={runs}
        selectedRunId={selectedRun?.id}
        onSelectRun={onSelectRun}
      />

      <div className="flex min-w-0 flex-col p-3.5">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Terminal className="size-3.5 text-muted-foreground" />
            运行信息与结构化日志
          </div>
          {selectedRun ? (
            <span className="text-3xs text-muted-foreground">
              {isRunPollable(selectedRun) || logMore
                ? '自动刷新中'
                : selectedRun.status === 'unknown'
                  ? '状态待核对'
                  : '运行已结束'}
            </span>
          ) : null}
        </div>

        {!selectedRun ? (
          <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-border/70 py-10 text-2xs text-muted-foreground">
            触发部署后会在这里实时显示构建阶段与结构化日志，或从左侧选择一条历史记录
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border/70 bg-muted/20 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <span>{selectedRun.environment}</span>
                  {selectedRun.buildNumber ? (
                    <span className="font-mono text-muted-foreground">
                      #{selectedRun.buildNumber}
                    </span>
                  ) : selectedRun.pipelineRunId ? (
                    <span className="font-mono text-muted-foreground">
                      #{selectedRun.pipelineRunId}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate font-mono text-3xs text-muted-foreground">
                  {selectedRun.jobFullName}
                </p>
              </div>
              <DeliveryStatusPill
                label={
                  selectedRun.result ||
                  DEPLOYMENT_STATUS_LABELS[selectedRun.status] ||
                  selectedRun.status
                }
                tone={statusTone(selectedRun.status)}
              />
            </div>

            {selectedRun.error ? (
              <div className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-2xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>{selectedRun.error}</span>
              </div>
            ) : null}

            {selectedRun.steps && selectedRun.steps.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedRun.steps.map((step, idx) => (
                  <span
                    key={`${step.jobId || idx}-${step.name}`}
                    className="inline-flex items-center gap-1.5 rounded border border-border/70 bg-muted/25 px-2 py-0.5 text-3xs"
                  >
                    <span className="text-foreground">{step.name}</span>
                    <span className="font-mono text-muted-foreground">{step.status}</span>
                  </span>
                ))}
              </div>
            ) : null}

            <DeploymentLogToolbar
              selectedRun={selectedRun}
              logJobs={logJobs}
              logJobId={logJobId}
              onChangeLogJob={handleChangeLogJob}
              logKeyword={logKeyword}
              onChangeKeyword={setLogKeyword}
              logLevelFilter={logLevelFilter}
              onChangeLevelFilter={setLogLevelFilter}
              totalLines={parsedLog.totalLines}
              issueCount={parsedLog.errorCount + parsedLog.warnCount}
              followLog={followLog}
              onChangeFollowLog={setFollowLog}
              hasLogText={Boolean(logText)}
              copiedLog={copiedLog}
              manualRefreshing={manualRefreshing}
              resolving={resolving}
              onCopyLog={() => void handleCopyLog()}
              onDownloadLog={handleDownloadLog}
              onScrollBottom={scrollLogToBottom}
              onManualRefresh={() => void readRunLog(true)}
              onResolveStuck={() => void handleResolveStuck()}
            />

            {logTruncated ? (
              <p className="mt-1.5 text-3xs text-muted-foreground">
                页面仅显示最近 1 MB 日志，完整内容请点击「打开构建」查看。
              </p>
            ) : null}

            <div
              ref={logBoxRef}
              className="scrollbar-sleek mt-2 max-h-[340px] min-h-[180px] flex-1 overflow-auto rounded-md border border-border/70 bg-background/80 py-1.5 font-mono text-[11.5px] leading-relaxed"
            >
              {parsedLog.lines.length > 0 ? (
                parsedLog.lines.map((line) => (
                  <div
                    key={line.lineNumber}
                    className={cn(
                      'grid grid-cols-[44px_minmax(0,1fr)] gap-2.5 border-l-2 px-2 py-px hover:bg-accent/30',
                      line.level === 'error'
                        ? 'border-l-red-500 bg-red-500/10 text-red-700 dark:text-red-400'
                        : line.level === 'warn'
                          ? 'border-l-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                          : line.level === 'success'
                            ? 'border-l-emerald-500 text-emerald-700 dark:text-emerald-400'
                            : 'border-l-transparent text-foreground/90'
                    )}
                  >
                    <span className="select-none text-right text-muted-foreground/60 tabular-nums">
                      {line.lineNumber}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{line.text}</span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-6 text-center text-2xs text-muted-foreground">
                  {logText
                    ? '当前过滤条件下没有匹配的日志行'
                    : logLoading
                      ? '正在读取日志...'
                      : logError
                        ? `日志读取未完成：${logError}`
                        : selectedRun.provider === 'yunxiao' && !logJobId
                          ? '等待云效流水线返回任务日志...'
                          : selectedRun.queueId && !selectedRun.buildNumber
                            ? '正在排队中，构建开始后将自动显示日志...'
                            : '暂无日志输出'}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
