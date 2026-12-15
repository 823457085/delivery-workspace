import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import Database from '../../../sqlite/sync-database'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { SessionParseCacheDatabase } from '../../parse-cache/session-parse-cache-database'
import type { PersistedSessionParseCacheEntry } from '../../parse-cache/session-parse-cache-store'
import { antigravityHistoryPromptHash } from './antigravity-history-prompt'
import {
  createAntigravitySessionResumeState,
  parseAntigravitySessionContent
} from './session-scanner-antigravity-parser'

const SESSION_ID = '9a4f8b21-3c6d-4e7a-8b10-1f2e3d4c5b6a'
const FILE = {
  path: `/home/ada/.gemini/antigravity-cli/brain/${SESSION_ID}/.system_generated/logs/transcript_full.jsonl`,
  mtimeMs: 1,
  modifiedAt: '2026-12-01T10:05:00.000Z'
}

function step(record: Record<string, unknown>): string {
  return JSON.stringify(record)
}

describe('Antigravity session scanner parser', () => {
  it('strips leading Orca context blocks from user titles and previews', async () => {
    const rawOpening =
      '<orca_context>mentioned /repo/auth.ts</orca_context>\n\nInvestigate login timeout'
    const lines = [
      step({
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        content: `<USER_REQUEST>${rawOpening}</USER_REQUEST>`,
        created_at: '2026-12-01T10:00:00.000Z'
      }),
      step({
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        content: 'Checking auth timeout handling.',
        created_at: '2026-12-01T10:00:05.000Z'
      })
    ]

    const session = await parseAntigravitySessionContent(FILE, lines.join('\n'), 'linux')
    expect(session).not.toBeNull()
    expect(session?.title).toBe('Investigate login timeout')
    expect(session?.previewMessages[0]?.text).toBe('Investigate login timeout')
    expect(session?.messageCount).toBe(2)
    expect(session?.antigravityOpeningPrompt).toEqual({
      hash: antigravityHistoryPromptHash(rawOpening),
      timestamp: '2026-12-01T10:00:00.000Z'
    })
  })

  it('skips pure Orca context user turns so the next real prompt seeds title and count', async () => {
    const lines = [
      step({
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        content: '<USER_REQUEST>[Orca: workspace context updated for this session]</USER_REQUEST>',
        created_at: '2026-12-01T10:00:00.000Z'
      }),
      step({
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        content: '<USER_REQUEST>Refactor retry backoff</USER_REQUEST>',
        created_at: '2026-12-01T10:00:10.000Z'
      })
    ]

    const session = await parseAntigravitySessionContent(FILE, lines.join('\n'), 'linux')
    expect(session).not.toBeNull()
    expect(session?.title).toBe('Refactor retry backoff')
    expect(session?.previewMessages).toHaveLength(1)
    expect(session?.previewMessages[0]?.text).toBe('Refactor retry backoff')
    expect(session?.messageCount).toBe(1)
  })

  it('reparses Antigravity rows cached before Orca context stripping once on upgrade', async () => {
    const root = await mkdtemp(join(tmpdir(), 'orca-antigravity-context-'))
    try {
      const cachePath = join(root, 'parse-cache.sqlite')
      const session = await parseAntigravitySessionContent(
        FILE,
        step({
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          content: '<USER_REQUEST>Refactor retry backoff</USER_REQUEST>',
          created_at: '2026-12-01T10:00:00.000Z'
        }),
        'linux'
      )
      if (!session) {
        throw new Error('expected a parsed session')
      }
      const stale = { ...session, title: '<orca_context>mentioned /repo/auth.ts</orca_context>' }
      const row = (cached: AiVaultSession): PersistedSessionParseCacheEntry => ({
        mtimeMs: 1,
        sizeBytes: 1,
        platform: 'linux',
        session: cached
      })
      const cache = new SessionParseCacheDatabase(cachePath)
      cache.write(
        [
          ['/antigravity.jsonl', row(stale)],
          ['/claude.jsonl', row({ ...stale, agent: 'claude' })]
        ],
        1
      )
      cache.close()
      const raw = new Database(cachePath)
      raw.prepare("DELETE FROM meta WHERE key = 'antigravity_orca_context_rows_version'").run()
      raw.close()

      const repaired = new SessionParseCacheDatabase(cachePath)
      try {
        expect(repaired.read('/antigravity.jsonl')).toBeUndefined()
        expect(repaired.read('/claude.jsonl')?.session?.agent).toBe('claude')
        repaired.write([['/antigravity.jsonl', row(session)]], 1)
      } finally {
        repaired.close()
      }

      const reopened = new SessionParseCacheDatabase(cachePath)
      try {
        expect(reopened.read('/antigravity.jsonl')?.session?.title).toBe('Refactor retry backoff')
      } finally {
        reopened.close()
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('extracts the latest model from Antigravity PLANNER_RESPONSE records', async () => {
    const lines = [
      step({
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        content: '<USER_REQUEST>Check build</USER_REQUEST>',
        created_at: '2026-12-01T10:00:00.000Z'
      }),
      step({
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-carbon-high',
        created_at: '2026-12-01T10:00:02.000Z'
      }),
      step({
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        content: 'Build is green.',
        created_at: '2026-12-01T10:00:05.000Z'
      })
    ]

    const session = await parseAntigravitySessionContent(FILE, lines.join('\n'), 'linux')
    expect(session?.model).toBe('gemini-4-neon-xhigh')
    expect(session?.messageCount).toBe(2)
  })

  it('excludes internal Antigravity subagent transcripts that open with SYSTEM_MESSAGE', async () => {
    const lines = [
      step({
        step_index: 0,
        source: 'SYSTEM',
        type: 'SYSTEM_MESSAGE',
        content:
          'The following is a <SYSTEM_MESSAGE> not actually sent by the user.\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-14T12:03:39Z sender=26a42379-ec5b-4cd3-a144-0530de61caa1 priority=MESSAGE_PRIORITY_HIGH content=Audit codebase\n</SYSTEM_MESSAGE>',
        created_at: '2026-12-14T12:03:39Z'
      }),
      step({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        content: 'Audit complete; report sent to parent agent.',
        created_at: '2026-12-14T12:20:00Z'
      })
    ]

    const session = await parseAntigravitySessionContent(FILE, lines.join('\n'), 'linux')
    expect(session).toBeNull()

    const state = createAntigravitySessionResumeState(FILE)
    state.consumeLine(lines[0]!)
    expect(state.shouldStop?.()).toBe(true)
    expect(state.identity?.()).toBeNull()
    expect(await state.finalize('linux')).toBeNull()
  })

  it('keeps user Antigravity sessions that receive a later SYSTEM_MESSAGE wakeup', async () => {
    const lines = [
      step({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        content: '<USER_REQUEST>Start background audit</USER_REQUEST>',
        created_at: '2026-12-14T12:00:00Z'
      }),
      step({
        step_index: 1,
        source: 'SYSTEM',
        type: 'SYSTEM_MESSAGE',
        content:
          '<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-14T12:05:00Z sender=00bb564e-a1a5-4ecd-8b0b-dcf33ac575ad content=Done\n</SYSTEM_MESSAGE>',
        created_at: '2026-12-14T12:05:00Z'
      }),
      step({
        step_index: 2,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-xhigh',
        content: 'Subagent finished.',
        created_at: '2026-12-14T12:05:10Z'
      })
    ]

    const session = await parseAntigravitySessionContent(FILE, lines.join('\n'), 'linux')
    expect(session).not.toBeNull()
    expect(session?.title).toBe('Start background audit')
    expect(session?.messageCount).toBe(2)
  })
})
