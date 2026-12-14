/**
 * 设计说明：一次定时维护包含扫描、周报和 Jira 回读，单项失败不能跳过其余项目。
 * 这里只负责串行调度和防重入；业务写入仍由原服务处理，注入任务便于隔离验证失败场景。
 */
import {
  computeAutomationScheduleBackoffMs,
  getDueAutomationSlot,
  SCHEDULED_SLICE_COMPLETION_HOUR,
  shouldCompleteScheduledSlicePlanItem,
  shouldDeferScheduledScan
} from './automation-core.mjs'
import { getDueWeeklyReportSlot, sanitizeWeeklyReportState } from './weekly-report.mjs'

function getDueScheduledSliceSlot(state, now) {
  if (!state.settings.autoCloseDueSplitTasks) return ''
  const cutoff = new Date(now)
  cutoff.setHours(SCHEDULED_SLICE_COMPLETION_HOUR, 0, 0, 0)
  const slot = getDueAutomationSlot(
    {
      ...state.settings,
      dailyTimes: [`${String(SCHEDULED_SLICE_COMPLETION_HOUR).padStart(2, '0')}:00`]
    },
    state.lastScheduledSlot,
    now
  )
  if (
    !slot ||
    state.runs?.some(
      (run) =>
        run.trigger === 'schedule' &&
        run.status === 'completed' &&
        Date.parse(run.startedAt) >= cutoff.getTime()
    )
  )
    return ''
  return state.plan?.some(
    (item) => item.category !== 'unsupported' && shouldCompleteScheduledSlicePlanItem(item, now)
  )
    ? slot
    : ''
}

export function createAutomationSchedulerTick({
  readState,
  runScan,
  runScheduledSliceScan,
  runWeeklyReport,
  reconcile,
  onError,
  now = () => new Date(),
  retryBackoffMs = 0,
  maxConsecutiveFailures = Infinity
}) {
  let pending = null
  let failureSlot = ''
  let failureCount = 0
  let retryNotBeforeMs = 0

  const runStep = async (name, task) => {
    try {
      await task()
    } catch (error) {
      onError(name, error)
    }
  }

  return function tick() {
    if (!pending) {
      pending = Promise.resolve()
        .then(async () => {
          await runStep('Automation scan', async () => {
            const currentNow = now()
            const state = await readState()
            const regularSlot = getDueAutomationSlot(
              state.settings,
              state.lastScheduledSlot,
              currentNow
            )
            const sliceSlot =
              regularSlot || !runScheduledSliceScan
                ? ''
                : getDueScheduledSliceSlot(state, currentNow)
            const slot = regularSlot || sliceSlot
            if (!slot) return
            if (shouldDeferScheduledScan(state, slot, currentNow)) return
            if (failureSlot === slot) {
              if (failureCount >= maxConsecutiveFailures) return
              if (retryNotBeforeMs > currentNow.getTime()) return
            }
            try {
              await (sliceSlot ? runScheduledSliceScan : runScan)('schedule', slot)
              if (failureSlot === slot) {
                failureSlot = ''
                failureCount = 0
                retryNotBeforeMs = 0
              }
            } catch (error) {
              failureCount = failureSlot === slot ? failureCount + 1 : 1
              failureSlot = slot
              retryNotBeforeMs =
                retryBackoffMs > 0
                  ? currentNow.getTime() +
                    computeAutomationScheduleBackoffMs(failureCount, retryBackoffMs)
                  : 0
              throw error
            }
          })
          await runStep('Weekly report generation', async () => {
            const state = await readState()
            const report = sanitizeWeeklyReportState(state.weeklyReport)
            const slot = getDueWeeklyReportSlot(report.settings, report.lastScheduledSlot, now())
            if (slot) await runWeeklyReport('schedule', slot)
          })
          await runStep('Jira reconciliation', reconcile)
        })
        .finally(() => {
          pending = null
        })
    }
    return pending
  }
}
