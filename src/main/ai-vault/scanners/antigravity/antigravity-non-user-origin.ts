import { extractString } from '../../../../shared/text/trimmed-string'
import {
  accumulatorSessionIdentity,
  cloneSessionAccumulator,
  finalizeSession
} from '../../parsing/session-scanner-accumulator'
import type {
  ResumableParseFinalizeOptions,
  ResumableSessionParseState,
  SessionAccumulator
} from '../../session-scanner-types'
import { parseJsonObject } from '../../parsing/session-json-object'
import { MAX_SESSION_TRANSCRIPT_RECORD_BYTES } from '../../transcripts/session-transcript-record-budget'

const SUBAGENT_MESSAGE_SENDER_RE = /\[Message\][^\n]*\bsender=([A-Za-z0-9-]+)(?=\s|$)/

/**
 * Antigravity CLI stores child subagent conversations under the same `brain/<id>` directory as
 * top-level user chats. Unlike user sessions (which start with USER_INPUT/REQUEST and only see
 * SYSTEM_MESSAGE later for background wakeups), spawned child conversations open with a SYSTEM
 * SYSTEM_MESSAGE delivering the parent agent's task.
 */
export function isAntigravityNonUserOpeningRecord(record: Record<string, unknown>): boolean {
  const source = extractString(record.source)
  const type = extractString(record.type)
  if (source !== 'SYSTEM' || type !== 'SYSTEM_MESSAGE') {
    return false
  }
  const content = extractString(record.content)
  if (!content) {
    return false
  }
  return content.includes('<SYSTEM_MESSAGE>') || SUBAGENT_MESSAGE_SENDER_RE.test(content)
}

export function extractAntigravityUserRequest(content: string): string | null {
  const opener = '<USER_REQUEST>'
  const startIndex = content.indexOf(opener)
  if (startIndex === -1) {
    return extractString(content)
  }
  const bodyStart = startIndex + opener.length
  const closerIndex = content.lastIndexOf('</USER_REQUEST>')
  const endIndex = closerIndex >= bodyStart ? closerIndex : -1
  return extractString(
    endIndex === -1 ? content.slice(bodyStart) : content.slice(bodyStart, endIndex)
  )
}

export type AntigravityParseState = {
  accumulator: SessionAccumulator
  sawFirstRecord: boolean
  nonUserOrigin: boolean
}

export function createAntigravityParseResumeState(
  accumulator: SessionAccumulator,
  consumeRecord: (accumulator: SessionAccumulator, record: Record<string, unknown>) => void
): ResumableSessionParseState {
  const wrap = (state: AntigravityParseState): ResumableSessionParseState => ({
    consumeLine: (line) => {
      if (state.nonUserOrigin || Buffer.byteLength(line) > MAX_SESSION_TRANSCRIPT_RECORD_BYTES) {
        return
      }
      const record = parseJsonObject(line)
      if (!record) {
        return
      }
      if (!state.sawFirstRecord) {
        state.sawFirstRecord = true
        if (isAntigravityNonUserOpeningRecord(record)) {
          state.nonUserOrigin = true
          return
        }
      }
      consumeRecord(state.accumulator, record)
    },
    shouldStop: () => state.nonUserOrigin,
    identity: () => (state.nonUserOrigin ? null : accumulatorSessionIdentity(state.accumulator)),
    clone: () =>
      wrap({
        accumulator: cloneSessionAccumulator(state.accumulator),
        sawFirstRecord: state.sawFirstRecord,
        nonUserOrigin: state.nonUserOrigin
      }),
    touchFile: (file) => {
      state.accumulator.modifiedAt = file.modifiedAt
    },
    finalize: (platform, options?: ResumableParseFinalizeOptions) =>
      state.nonUserOrigin
        ? null
        : finalizeSession(cloneSessionAccumulator(state.accumulator), platform, {
            ...options,
            titleKind: 'fallback'
          })
  })

  return wrap({
    accumulator,
    sawFirstRecord: false,
    nonUserOrigin: false
  })
}
