import type {
  TeamChatMessage,
  TeamCollaborationEnvelope,
  TeamRoomSummary,
  TeamRun,
  TeamTurn
} from './team-chat-types'
import { isTaskActive, TEAM_ROLE_LABELS, workspaceFolderName } from './team-chat-helpers'

type StructuredReportShape = {
  conversationReply?: { text?: string }
  summary?: string
  conclusion?: string
  findings?: { title?: string; severity?: string; detail?: string; location?: string }[]
  nextSteps?: string[]
  taskPlan?: {
    templateId?: string
    reason?: string
    risk?: string
    allowedPaths?: string[]
    acceptanceCriteria?: { id?: string; text?: string }[]
    risks?: string[]
  }
  taskResult?: {
    summary?: string
    conclusion?: string
    findings?: { title?: string; severity?: string; detail?: string; location?: string }[]
    nextSteps?: string[]
  }
}

function parseStructuredPayload(trimmed: string): StructuredReportShape | null {
  const deliveryFence = /```delivery-report\s*([\s\S]*?)```/.exec(trimmed)
  const fullJsonFence = /^```(?:json)?\s*([\s\S]*?)```$/.exec(trimmed)
  const candidate = deliveryFence
    ? deliveryFence[1].trim()
    : fullJsonFence
      ? fullJsonFence[1].trim()
      : trimmed
  if (!candidate.startsWith('{') || !candidate.endsWith('}')) {
    return null
  }
  try {
    const parsed = JSON.parse(candidate) as StructuredReportShape
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.conversationReply ||
        parsed.taskPlan ||
        parsed.taskResult ||
        parsed.summary ||
        parsed.findings)
    ) {
      return parsed
    }
  } catch {
    return null
  }
  return null
}

export function extractTurnMarkdown(raw: string): {
  markdown: string
  hasRawReport: boolean
} {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { markdown: '', hasRawReport: false }
  }
  const parsed = parseStructuredPayload(trimmed)
  if (!parsed) {
    return { markdown: trimmed, hasRawReport: false }
  }

  const parts: string[] = []
  if (parsed.conversationReply?.text?.trim()) {
    parts.push(parsed.conversationReply.text.trim())
  }

  const plan = parsed.taskPlan
  if (plan) {
    if (plan.reason?.trim()) {
      parts.push(`**协作安排与方案**\n\n${plan.reason.trim()}`)
    }
    const metaBits = [
      plan.templateId ? `模板：\`${plan.templateId}\`` : '',
      plan.risk ? `风险等级：\`${plan.risk}\`` : ''
    ].filter(Boolean)
    if (metaBits.length > 0) {
      parts.push(metaBits.join(' · '))
    }
    if (Array.isArray(plan.allowedPaths) && plan.allowedPaths.length > 0) {
      parts.push(
        `**允许改动范围**：${plan.allowedPaths
          .slice(0, 8)
          .map((p) => `\`${p}\``)
          .join('、')}`
      )
    }
    if (Array.isArray(plan.acceptanceCriteria) && plan.acceptanceCriteria.length > 0) {
      parts.push(
        `**验收门禁**\n${plan.acceptanceCriteria
          .slice(0, 8)
          .map((c, idx) => `${idx + 1}. ${c.id ? `**${c.id}** ` : ''}${c.text || ''}`)
          .join('\n')}`
      )
    }
    if (Array.isArray(plan.risks) && plan.risks.length > 0) {
      parts.push(
        `**风险提示**\n${plan.risks
          .slice(0, 5)
          .map((r) => `- ${r}`)
          .join('\n')}`
      )
    }
  }

  const res = parsed.taskResult ?? parsed
  if (res.summary?.trim() && res.summary.trim() !== parsed.conversationReply?.text?.trim()) {
    parts.push(res.summary.trim())
  }
  if (res.conclusion?.trim()) {
    parts.push(`**结论**：${res.conclusion.trim()}`)
  }
  if (Array.isArray(res.findings) && res.findings.length > 0) {
    parts.push(
      res.findings
        .map(
          (f, idx) =>
            `${idx + 1}. ${f.severity ? `**[${f.severity}]** ` : ''}${f.title || ''}${f.location ? ` (\`${f.location}\`)` : ''}${f.detail ? `\n   ${f.detail}` : ''}`
        )
        .join('\n')
    )
  }
  if (Array.isArray(res.nextSteps) && res.nextSteps.length > 0) {
    parts.push(`**建议下一步**\n${res.nextSteps.map((s) => `- ${s}`).join('\n')}`)
  }

  return parts.length > 0
    ? { markdown: parts.join('\n\n'), hasRawReport: true }
    : { markdown: trimmed, hasRawReport: false }
}

export type StreamChatItem = {
  id: string
  taskId: string
  message: TeamChatMessage
  authorName: string
  roleId?: string
  questionState?: 'pending' | 'answered' | 'expired'
}

export function buildCollaborationChatStream(
  envelopes: TeamCollaborationEnvelope[],
  runs: TeamRun[],
  taskId?: string
): StreamChatItem[] {
  if (!taskId) {
    return []
  }
  const targetEnvelopes = envelopes.filter((e) => e.task?.id === taskId)
  const items: StreamChatItem[] = []
  const seen = new Set<string>()
  const runMap = new Map(runs.map((r) => [r.id, r]))

  for (const env of targetEnvelopes) {
    const task = env.task
    const latestPlanNode = (task.nodes ?? []).findLast(
      (n) => n.stage === 'plan' && !['answer', 'coordinate'].includes(n.purpose || '')
    )
    const rawMessages = [...(task.chat?.messages ?? [])].sort(
      (a, b) => (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0)
    )
    const initialUserId = rawMessages.find((m) => m.role === 'user')?.id
    let currentUserId = ''

    for (const msg of rawMessages) {
      if (msg.role === 'user') {
        currentUserId = msg.id
      }
      if (seen.has(msg.id)) {
        continue
      }
      seen.add(msg.id)
      if (msg.id === initialUserId || msg.kind === 'progress' || msg.kind === 'delivery') {
        continue
      }
      const isFollowUp = Boolean(currentUserId && currentUserId !== initialUserId)
      if (
        msg.kind === 'handoff' &&
        (!isFollowUp ||
          !msg.text.trim() ||
          (msg.profileId === 'leader' && /^交给[^\r\n]+处理。$/.test(msg.text.trim())))
      ) {
        continue
      }
      if (
        msg.role !== 'user' &&
        !isFollowUp &&
        msg.kind !== 'question' &&
        !msg.hostGenerated &&
        (task.nodes ?? []).some(
          (n) => n.id === msg.nodeId && n.runId && runMap.get(n.runId)?.result
        )
      ) {
        continue
      }

      let questionState: 'pending' | 'answered' | 'expired' | undefined
      if (msg.kind === 'question') {
        const answeredInChat = rawMessages.some((m) => m.replyTo === msg.id)
        const isPlanQuestion = Boolean(
          latestPlanNode &&
          task.plan?.questions?.some(
            (q) => q.id && msg.id === `plan-question:${latestPlanNode.id}:${q.id}`
          )
        )
        const askEntry = env.messages?.find(
          (m) =>
            (m.id === msg.id || m.correlationId === msg.id) &&
            m.type === 'ask' &&
            m.to?.kind === 'user'
        )
        if (answeredInChat || askEntry?.processing === 'answered') {
          questionState = 'answered'
        } else if (isPlanQuestion) {
          questionState = isTaskActive(task.state) ? 'pending' : 'expired'
        } else if (askEntry) {
          const waitingNode = (task.nodes ?? []).some(
            (n) =>
              n.status === 'waiting_input' &&
              (n.attempt !== undefined
                ? `${n.id}:${n.attempt}` === askEntry.nodeId
                : askEntry.nodeId === n.id || Boolean(askEntry.nodeId?.startsWith(`${n.id}:`)))
          )
          questionState =
            isTaskActive(task.state) && askEntry.processing !== 'expired' && waitingNode
              ? 'pending'
              : 'expired'
        }
      }

      const authorName =
        msg.role === 'user'
          ? '你'
          : msg.hostGenerated
            ? '工作台回执'
            : TEAM_ROLE_LABELS[msg.profileId || ''] || '团队协调'

      items.push({
        id: msg.id,
        taskId: task.id,
        message: msg,
        authorName,
        roleId: msg.profileId,
        questionState
      })
    }
  }
  return items
}

export type RoomSection = {
  id: string
  label: string
  path: string
  pinned: boolean
  rooms: TeamRoomSummary[]
}

export function groupRoomsByProject(
  rooms: TeamRoomSummary[],
  pinnedIds: ReadonlySet<string>,
  query: string,
  resolveProjectLabel?: (workspacePath?: string) => { key: string; label: string } | null
): RoomSection[] {
  const term = query.trim().toLowerCase()
  const filtered = term
    ? rooms.filter((r) => {
        const resolved = resolveProjectLabel?.(r.workspacePath)
        return (
          r.title.toLowerCase().includes(term) ||
          (r.workspacePath || '').toLowerCase().includes(term) ||
          (resolved?.label || '').toLowerCase().includes(term)
        )
      })
    : rooms

  const sorted = [...filtered].sort(
    (a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0)
  )
  const map = new Map<string, RoomSection>()
  for (const room of sorted) {
    const isPinned = pinnedIds.has(room.id)
    const resolved = isPinned ? null : resolveProjectLabel?.(room.workspacePath)
    const id = isPinned
      ? '__pinned__'
      : resolved?.key || room.workspacePath?.trim() || '__unassigned__'
    const label = isPinned ? '置顶群聊' : resolved?.label || workspaceFolderName(room.workspacePath)
    let section = map.get(id)
    if (!section) {
      section = {
        id,
        label,
        path: isPinned ? '' : room.workspacePath || '',
        pinned: isPinned,
        rooms: []
      }
      map.set(id, section)
    }
    section.rooms.push(room)
  }
  return [...map.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned))
}

export function getTurnOutput(turn: TeamTurn, run?: TeamRun): string {
  return (
    turn.result || run?.result || run?.output || run?.summary || turn.output || turn.summary || ''
  )
}
