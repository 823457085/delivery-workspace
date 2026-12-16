import { describe, expect, it } from 'vitest'
import { classifyProviderFrame } from './provider-frame-disposition'
import { unhandledProviderFrameJournalItem } from './unhandled-provider-frame'

const CHRONICLE_WARNING =
  'Under-development features enabled: chronicle. Under-development features are incomplete and may behave unpredictably. To suppress this warning, set `suppress_unstable_features_warning = true` in /Users/example/.codex/config.toml.'

describe('provider-frame-disposition Codex unstable feature warnings', () => {
  it('suppresses Codex unstable-feature startup warning and configWarning frames', () => {
    const warningPayload = { threadId: 'thread-1', message: CHRONICLE_WARNING }
    expect(classifyProviderFrame('codex', 'notification:warning', warningPayload)).toBe(
      'suppressed-benign'
    )
    expect(
      unhandledProviderFrameJournalItem('codex', 'notification:warning', warningPayload)
    ).toBeNull()

    const configWarningPayload = {
      summary: 'Under-development features enabled: chronicle.',
      details: 'To suppress this warning, set `suppress_unstable_features_warning = true`.'
    }
    expect(classifyProviderFrame('codex', 'notification:configWarning', configWarningPayload)).toBe(
      'suppressed-benign'
    )
    expect(
      unhandledProviderFrameJournalItem('codex', 'notification:configWarning', configWarningPayload)
    ).toBeNull()
  })

  it('keeps other Codex warnings as error-surface journal items', () => {
    const realWarning = { threadId: 'thread-1', message: 'MCP server failed to start' }
    expect(classifyProviderFrame('codex', 'notification:warning', realWarning)).toBe(
      'error-surface'
    )
    const item = unhandledProviderFrameJournalItem('codex', 'notification:warning', realWarning)
    expect(item?.body.tone).toBe('warning')
    expect(item?.body.text).toBe('MCP server failed to start')
  })
})
