import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../sqlite/sync-database'
import { parseOrcaJournalSqliteSession } from './session-scanner-orca-journal-sqlite-read'
import {
  acpHandle,
  makeRecord,
  seedJournalDb
} from './session-scanner-orca-journal-seed.test-fixture'

describe('adopted Antigravity subagent journal filtering', () => {
  const dirs: string[] = []

  afterEach(async () => {
    for (const dir of dirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('excludes unnamed legacy_import Antigravity journals with zero user messages', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-journal-agy-subagent-'))
    dirs.push(dir)
    const dbPath = join(dir, 'agent-session-domain.db')
    const subagentRecord = makeRecord({
      sessionId: '18334714-197a-4067-8956-039c41cc18e6',
      provider: 'antigravity',
      workspaceId: 'repo-1::/repo/app',
      launchDirectory: '/repo/app',
      handle: acpHandle('antigravity', '00bb564e-a1a5-4ecd-8b0b-dcf33ac575ad')
    })
    const userRecord = makeRecord({
      sessionId: '57bd5627-197a-4067-8956-039c41cc18e6',
      provider: 'antigravity',
      workspaceId: 'repo-1::/repo/app',
      launchDirectory: '/repo/app',
      handle: acpHandle('antigravity', '26a42379-ec5b-4cd3-a144-0530de61caa1')
    })
    seedJournalDb(dbPath, [
      {
        record: subagentRecord,
        lastActivityAt: 1_775_000_200_000,
        lastSequence: 2,
        messages: [
          {
            itemId: 'legacy:antigravity:00bb564e:step:362',
            ordinal: 1,
            role: 'assistant',
            text: 'Audit complete; report sent to parent agent.'
          }
        ]
      },
      {
        record: userRecord,
        lastActivityAt: 1_775_000_300_000,
        lastSequence: 4,
        messages: [
          { itemId: 'u1', ordinal: 1, role: 'user', text: 'Inspect the build' },
          { itemId: 'a1', ordinal: 2, role: 'assistant', text: 'Build looks good.' }
        ]
      }
    ])

    const db = new Database(dbPath)
    try {
      const origin = JSON.stringify({
        raw: { version: 1, kind: 'legacy_import' }
      })
      db.prepare('UPDATE journal_chat_state SET history_origin_json = ?').run(origin)
    } finally {
      db.close()
    }

    expect(
      parseOrcaJournalSqliteSession({
        dbPath,
        orcaSessionId: subagentRecord.sessionId,
        platform: 'darwin'
      })
    ).toBeNull()

    const kept = parseOrcaJournalSqliteSession({
      dbPath,
      orcaSessionId: userRecord.sessionId,
      platform: 'darwin'
    })
    expect(kept).not.toBeNull()
    expect(kept?.title).toBe('Inspect the build')
  })
})
