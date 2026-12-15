import { columnExists } from '../../../opencode-usage/schema-helpers'
import type SyncDatabase from '../../../sqlite/sync-database'
import { asRecord } from '../../parsing/session-record-fields'

const CONTEXT_CLEAR_FLOOR_SQL =
  'SELECT MAX(sequence) AS sequence FROM journal_items WHERE session_id = ? AND epoch = ? AND hidden = 0 AND context_clear = 1'

export function latestContextClearSequence(
  db: SyncDatabase,
  sessionId: string,
  epoch: string
): number | null {
  const seq = asRecord(db.prepare(CONTEXT_CLEAR_FLOOR_SQL).get(sessionId, epoch))?.sequence
  return typeof seq === 'number' ? seq : null
}

/**
 * Legacy-imported Antigravity journals with zero visible user messages and no explicit name come
 * from previously opened Antigravity subagent transcripts; exclude them from top-level listings.
 */
export function isAdoptedAntigravitySubagentJournal(
  db: SyncDatabase,
  sessionId: string,
  header: { epoch: string; provider: string; conversationName: string | null },
  contextFloor: number | null
): boolean {
  if (header.provider !== 'antigravity' || header.conversationName || contextFloor !== null) {
    return false
  }
  if (!columnExists(db, 'journal_chat_state', 'history_origin_json')) {
    return false
  }
  const originRow = asRecord(
    db
      .prepare('SELECT history_origin_json FROM journal_chat_state WHERE session_id = ?')
      .get(sessionId)
  )
  const originJson =
    typeof originRow?.history_origin_json === 'string' ? originRow.history_origin_json : null
  if (!originJson) {
    return false
  }
  try {
    const parsed = asRecord(JSON.parse(originJson))
    const raw = asRecord(parsed?.raw)
    if (raw?.kind !== 'legacy_import') {
      return false
    }
  } catch {
    return false
  }
  const hasUser = db
    .prepare(
      `SELECT 1 FROM journal_items
       WHERE session_id = ? AND epoch = ? AND hidden = 0 AND root = 1
         AND kind = 'message' AND message_role = 'user'
       LIMIT 1`
    )
    .get(sessionId, header.epoch)
  return !hasUser
}
