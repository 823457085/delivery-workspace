import type { TeamRoomSummary } from './team-chat-types'

export const TEAM_ROLE_LABELS: Record<string, string> = {
  leader: '研发负责人',
  analyst: '需求分析师',
  architect: '技术架构师',
  engineer: '平台工程师',
  frontend: '前端工程师',
  verifier: '测试工程师',
  reviewer: '代码审查员',
  reporter: '交付专员',
  batch: '批量开发',
  second_opinion: '独立顾问'
}

export const TEAM_CAPABILITY_LABELS: Record<string, string> = {
  read: '分析协调',
  write: '代码实现',
  verify: '测试验证',
  review: '代码审查',
  report: '交付汇总'
}

export const TEAM_QUICK_PROMPTS = [
  {
    code: '01',
    tag: '轻量快修',
    label: 'Bug 根因排查与最小修复',
    detail: '快速定位根因、做最小必要修复并由独立模型复核',
    memberIds: ['engineer', 'reviewer'] as string[],
    prompt:
      '请先基于当前工作区定位以下问题的根因（附精确 file:line 证据），给出最小必要改动方案并直接修复，随后由审查岗位独立核对 diff 与回归风险：\n问题描述：'
  },
  {
    code: '02',
    tag: '改动自检',
    label: '增量改动上线前自检',
    detail: '只读审查当前未合并改动与直接调用方风险',
    memberIds: ['reviewer'] as string[],
    prompt:
      '请仅针对当前工作区最近的未合并/分支增量改动及直接调用方做上线前审查，区分“本次新引入问题”与“历史存量问题”，给出精确 file:line 证据与验证建议，本轮先不直接改代码。'
  },
  {
    code: '03',
    tag: '先出方案',
    label: '先出改造计划再动手',
    detail: '列出文件边界、示范文件与验证门禁，确认后实施',
    memberIds: [] as string[],
    prompt:
      '请针对我接下来指定的模块输出一份面向零上下文执行模型的自包含改造计划：包含现状代码片段（file:line）、可模仿的示范文件、允许与禁改文件边界、每步可执行的验证门禁命令及 STOP 熔断条件，确认后再进入实施。'
  },
  {
    code: '04',
    tag: '全面体检',
    label: '代码体检与排优清单',
    detail: '只看不改，排查隐患并按收益÷工时优先级排序',
    memberIds: ['analyst', 'reviewer'] as string[],
    prompt:
      '请先只读摸底当前项目（读取 README、AGENTS.md、ADR/DESIGN.md 与构建测试脚本），围绕正确性、安全、性能、测试缺口与技术债做证据化体检；亲自复核每处 file:line、剔除刻意折中（by-design）后，按收益÷工时杠杆率输出排序清单供我选择，本轮先不要修改源码。'
  }
] as const

const ACTIVE_TASK_STATES = new Set([
  'planning',
  'running',
  'waiting_input',
  'awaiting_plan',
  'blocked',
  'needs_decision',
  'needs_reconciliation'
])

export function isTaskActive(state?: string): boolean {
  return Boolean(state && ACTIVE_TASK_STATES.has(state))
}

export function roleBadgeStyle(roleId?: string): { letter: string; className: string } {
  switch (roleId) {
    case 'leader':
      return { letter: '领', className: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30' }
    case 'analyst':
      return { letter: '需', className: 'bg-sky-500/15 text-sky-400 border-sky-500/30' }
    case 'architect':
      return { letter: '架', className: 'bg-violet-500/15 text-violet-400 border-violet-500/30' }
    case 'engineer':
      return { letter: '工', className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
    case 'frontend':
      return { letter: '前', className: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' }
    case 'verifier':
      return { letter: '测', className: 'bg-amber-500/15 text-amber-400 border-amber-500/30' }
    case 'reviewer':
      return { letter: '审', className: 'bg-rose-500/15 text-rose-400 border-rose-500/30' }
    case 'reporter':
      return { letter: '交', className: 'bg-teal-500/15 text-teal-400 border-teal-500/30' }
    default:
      return { letter: '协', className: 'bg-muted text-muted-foreground border-border' }
  }
}

export function formatRoomStatus(room: TeamRoomSummary): {
  label: string
  tone: 'active' | 'success' | 'warning' | 'danger' | 'neutral'
} {
  if (room.waitingForLogin) {
    return { label: '等待登录测试环境', tone: 'warning' }
  }
  if (room.paused) {
    return { label: '已暂停', tone: 'warning' }
  }
  if (room.state === 'failed') {
    return { label: '被阻塞', tone: 'danger' }
  }
  if (room.activeMember) {
    return { label: `${room.activeMember}处理中`, tone: 'active' }
  }
  if (room.state === 'running' || room.state === 'queued') {
    return { label: '处理中', tone: 'active' }
  }
  if (room.state === 'completed') {
    return { label: '本轮完成', tone: 'success' }
  }
  if (room.state === 'cancelled') {
    return { label: '已取消', tone: 'neutral' }
  }
  return { label: '待执行', tone: 'neutral' }
}

export function formatCollaborationState(state?: string): {
  label: string
  tone: 'active' | 'success' | 'warning' | 'danger' | 'neutral'
} {
  switch (state) {
    case 'planning':
      return { label: '正在制定计划', tone: 'active' }
    case 'awaiting_plan':
      return { label: '等待你确认计划', tone: 'warning' }
    case 'waiting_input':
      return { label: '等待你回复', tone: 'warning' }
    case 'running':
      return { label: '团队协作中', tone: 'active' }
    case 'blocked':
    case 'needs_decision':
    case 'needs_reconciliation':
      return { label: '需要你处理', tone: 'danger' }
    case 'completed':
    case 'accepted':
    case 'awaiting_acceptance':
      return { label: '本轮已完成', tone: 'success' }
    case 'cancelled':
    case 'rejected':
      return { label: '已终止', tone: 'neutral' }
    default:
      return { label: '待命', tone: 'neutral' }
  }
}

export function formatTurnState(state?: string): {
  label: string
  tone: 'active' | 'success' | 'warning' | 'danger' | 'neutral'
} {
  switch (state) {
    case 'queued':
      return { label: '排队中', tone: 'active' }
    case 'running':
      return { label: '正在处理', tone: 'active' }
    case 'saving':
      return { label: '保存中', tone: 'active' }
    case 'completed':
      return { label: '已回复', tone: 'success' }
    case 'failed':
      return { label: '执行失败', tone: 'danger' }
    case 'interrupted':
      return { label: '运行中断', tone: 'warning' }
    case 'cancelled':
      return { label: '已取消', tone: 'neutral' }
    default:
      return { label: '待执行', tone: 'neutral' }
  }
}

export function formatShortTime(value?: string): string {
  if (!value) {
    return ''
  }
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) {
    return ''
  }
  const d = new Date(ms)
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  return sameDay
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

export function workspaceFolderName(workspacePath?: string): string {
  if (!workspacePath?.trim()) {
    return '未指定工作区'
  }
  const parts = workspacePath.trim().replace(/\/+$/, '').split('/')
  return parts.at(-1) || workspacePath
}
