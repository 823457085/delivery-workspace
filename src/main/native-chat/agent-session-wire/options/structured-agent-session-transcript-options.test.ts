import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  parseAntigravityTranscriptLineOptions,
  parseClaudeTranscriptLineOptions,
  parseCodexTranscriptLineOptions,
  readRecordedOptionsFromJsonlFile
} from './structured-agent-session-transcript-options'

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function createTempFile(name: string, content: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-transcript-opts-'))
  tempDirs.push(dir)
  const filePath = join(dir, name)
  await writeFile(filePath, content, 'utf8')
  return filePath
}

describe('structured-agent-session-transcript-options', () => {
  it('parses Codex turn_context, thread_settings_applied, and token_count fallback lines', () => {
    expect(
      parseCodexTranscriptLineOptions(
        JSON.stringify({
          type: 'turn_context',
          payload: { model: 'gpt-6.3-astra', effort: 'ultra' }
        })
      )
    ).toEqual({ model: 'gpt-6.3-astra', effort: 'ultra', authoritative: true })

    expect(
      parseCodexTranscriptLineOptions(
        JSON.stringify({
          type: 'event_msg',
          payload: {
            type: 'thread_settings_applied',
            settings: { model: 'gpt-6.2-sol', reasoning_effort: 'high' }
          }
        })
      )
    ).toEqual({ model: 'gpt-6.2-sol', effort: 'high', authoritative: true })

    expect(
      parseCodexTranscriptLineOptions(
        JSON.stringify({
          type: 'event_msg',
          payload: { type: 'token_count', model: 'gpt-6.1-sol' }
        })
      )
    ).toEqual({ model: 'gpt-6.1-sol', authoritative: false })
  })

  it('parses Claude assistant/system models and skips synthetic placeholders', () => {
    expect(
      parseClaudeTranscriptLineOptions(
        JSON.stringify({ type: 'assistant', message: { model: '<synthetic>' } })
      )
    ).toBeNull()

    expect(
      parseClaudeTranscriptLineOptions(
        JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5' } })
      )
    ).toEqual({ model: 'claude-opus-5-5', authoritative: true })
  })

  it('parses Antigravity PLANNER_RESPONSE model lines', () => {
    expect(
      parseAntigravityTranscriptLineOptions(
        JSON.stringify({
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon-xhigh'
        })
      )
    ).toEqual({ model: 'gemini-4-neon-xhigh', authoritative: true })

    expect(
      parseAntigravityTranscriptLineOptions(
        JSON.stringify({
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          model: 'gemini-4-neon-xhigh'
        })
      )
    ).toBeNull()
  })

  it('reads the newest model and effort backwards across multiple chunks', async () => {
    const padding = JSON.stringify({ type: 'response_item', payload: { text: 'x'.repeat(2048) } })
    const lines = [
      JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6.1-sol', effort: 'low' } }),
      ...Array.from({ length: 20 }, () => padding),
      JSON.stringify({
        type: 'turn_context',
        payload: { model: 'gpt-6.3-astra', effort: 'ultra' }
      }),
      // Push the newest turn_context past the first 256 KiB backward chunk.
      ...Array.from({ length: 180 }, () => padding)
    ]
    const filePath = await createTempFile('rollout.jsonl', `${lines.join('\n')}\n`)
    const result = await readRecordedOptionsFromJsonlFile(filePath, {
      parse: parseCodexTranscriptLineOptions,
      wantsEffort: true
    })
    expect(result).toEqual({ model: 'gpt-6.3-astra', effort: 'ultra' })

    // Updating the file invalidates the stat-based cache.
    await writeFile(
      filePath,
      `${lines.join('\n')}\n${JSON.stringify({
        type: 'turn_context',
        payload: { model: 'gpt-6.2-sol', effort: 'max' }
      })}\n`,
      'utf8'
    )
    const updated = await readRecordedOptionsFromJsonlFile(filePath, {
      parse: parseCodexTranscriptLineOptions,
      wantsEffort: true
    })
    expect(updated).toEqual({ model: 'gpt-6.2-sol', effort: 'max' })
  })
})
