import { extractString } from '../../../../shared/text/trimmed-string'
import { parseJsonObject } from '../../../ai-vault/parsing/session-json-object'
import { asRecord } from '../../../ai-vault/parsing/session-record-fields'

export type RecordedTranscriptOptions = {
  model?: string
  effort?: string
}

export type ParsedLineOptions = RecordedTranscriptOptions & {
  authoritative: boolean
}

export type LineOptionsParser = {
  parse: (line: string) => ParsedLineOptions | null
  wantsEffort: boolean
}

const CLAUDE_SYNTHETIC_MODEL = '<synthetic>'

export function parseCodexTranscriptLineOptions(line: string): ParsedLineOptions | null {
  if (
    !line.includes('"turn_context"') &&
    !line.includes('"thread_settings_applied"') &&
    !line.includes('"token_count"')
  ) {
    return null
  }
  const record = parseJsonObject(line)
  const payload = asRecord(record?.payload)
  if (!record || !payload) {
    return null
  }
  if (record.type === 'turn_context') {
    const model = extractString(payload.model) ?? undefined
    const effort =
      extractString(payload.effort) ?? extractString(payload.reasoning_effort) ?? undefined
    return model || effort ? { model, effort, authoritative: true } : null
  }
  if (record.type !== 'event_msg') {
    return null
  }
  if (payload.type === 'thread_settings_applied') {
    const settings = asRecord(payload.settings)
    const model = extractString(payload.model) ?? extractString(settings?.model) ?? undefined
    const effort =
      extractString(payload.reasoning_effort) ??
      extractString(payload.effort) ??
      extractString(settings?.reasoning_effort) ??
      extractString(settings?.effort) ??
      undefined
    return model || effort ? { model, effort, authoritative: true } : null
  }
  if (payload.type === 'token_count') {
    const model =
      extractString(payload.model) ?? extractString(asRecord(payload.info)?.model) ?? undefined
    return model ? { model, authoritative: false } : null
  }
  return null
}

export function parseClaudeTranscriptLineOptions(line: string): ParsedLineOptions | null {
  if (!line.includes('"model"')) {
    return null
  }
  const record = parseJsonObject(line)
  const raw =
    record?.type === 'assistant'
      ? extractString(asRecord(record.message)?.model)
      : record?.type === 'system'
        ? extractString(record.model)
        : null
  return raw && raw !== CLAUDE_SYNTHETIC_MODEL ? { model: raw, authoritative: true } : null
}

export function parseAntigravityTranscriptLineOptions(line: string): ParsedLineOptions | null {
  if (!line.includes('"PLANNER_RESPONSE"') || !line.includes('"model"')) {
    return null
  }
  const record = parseJsonObject(line)
  if (!record || record.type !== 'PLANNER_RESPONSE') {
    return null
  }
  const source = extractString(record.source)
  if (source && source !== 'MODEL') {
    return null
  }
  const model = extractString(record.model)
  return model ? { model, authoritative: true } : null
}
