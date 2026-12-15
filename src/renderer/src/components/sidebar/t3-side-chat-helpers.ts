export type SideChatRunPollItem = {
  id: string
  conversationId?: string
  status?: string
  result?: string
  resultReady?: boolean
  error?: string
}

export type SideChatRunStartResponse =
  | SideChatRunPollItem
  | { run?: SideChatRunPollItem }
  | null
  | undefined

export function resolveSideChatRunStart(
  res: SideChatRunStartResponse
): { id: string; conversationId?: string } | null {
  if (!res || typeof res !== 'object') {
    return null
  }
  const candidate = 'run' in res && res.run ? res.run : (res as SideChatRunPollItem)
  if (!candidate || typeof candidate.id !== 'string' || !candidate.id.trim()) {
    return null
  }
  return {
    id: candidate.id,
    ...(typeof candidate.conversationId === 'string' && candidate.conversationId
      ? { conversationId: candidate.conversationId }
      : {})
  }
}

export function isSideChatRunSettled(hit: SideChatRunPollItem): boolean {
  if (hit.status === 'completed') {
    if (hit.resultReady === false && !hit.result?.trim()) {
      return false
    }
    return true
  }
  return (
    hit.status === 'failed' ||
    hit.status === 'interrupted' ||
    hit.status === 'stopped' ||
    hit.status === 'cancelled'
  )
}

export function extractCleanSideChatReply(raw: string): string {
  const trimmed = raw.trim()
  const match = trimmed.match(/```delivery-report\s*([\s\S]*?)```/i)
  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]) as {
        conversationReply?: { text?: string }
        summary?: string
      }
      if (parsed.conversationReply?.text) {
        return parsed.conversationReply.text.trim()
      }
      if (parsed.summary) {
        return parsed.summary.trim()
      }
    } catch {
      // fall through
    }
  }
  return trimmed
}
