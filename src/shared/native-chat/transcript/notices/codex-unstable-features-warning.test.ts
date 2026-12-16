import { describe, expect, it } from 'vitest'
import type { NativeChatBlock } from '../../native-chat-types'
import { nativeChatNoticeBlock } from './native-chat-notice'
import {
  isCodexUnstableFeaturesWarningBlock,
  isCodexUnstableFeaturesWarningPayload
} from './codex-unstable-features-warning'
import { nativeChatRowRendersContent } from '../row-content/native-chat-row-content'

const CHRONICLE_WARNING =
  'Under-development features enabled: chronicle. Under-development features are incomplete and may behave unpredictably. To suppress this warning, set `suppress_unstable_features_warning = true` in /Users/example/.codex/config.toml.'

function codexWarningBlock(text: string, kind = 'notification:warning'): NativeChatBlock {
  return {
    type: 'text',
    text,
    tone: 'warning',
    providerFrame: {
      provider: 'codex',
      kind,
      payload: {
        head: JSON.stringify({ message: text }),
        byteLength: text.length,
        digest: 'sha256:test',
        truncated: false
      }
    }
  }
}

describe('codex-unstable-features-warning', () => {
  it('suppresses Codex unstable-feature startup warnings in warning and configWarning payloads', () => {
    expect(isCodexUnstableFeaturesWarningPayload({ message: CHRONICLE_WARNING })).toBe(true)
    expect(
      isCodexUnstableFeaturesWarningPayload({
        summary: 'Under-development features enabled: chronicle.',
        details: 'To suppress this warning, set `suppress_unstable_features_warning = true`.'
      })
    ).toBe(true)
  })

  it('preserves unrelated Codex warnings', () => {
    expect(
      isCodexUnstableFeaturesWarningPayload({
        message: 'Invalid TOML syntax in /Users/example/.codex/config.toml'
      })
    ).toBe(false)
    expect(
      isCodexUnstableFeaturesWarningPayload({
        summary: 'MCP server failed to start'
      })
    ).toBe(false)
  })

  it('hides already-saved unstable-feature warning rows without hiding real warnings or prose', () => {
    const unstableBlock = codexWarningBlock(CHRONICLE_WARNING)
    expect(isCodexUnstableFeaturesWarningBlock(unstableBlock)).toBe(true)
    expect(nativeChatRowRendersContent([unstableBlock])).toBe(false)
    expect(nativeChatNoticeBlock([unstableBlock])).toBeUndefined()

    const configWarningBlock = codexWarningBlock(CHRONICLE_WARNING, 'notification:configWarning')
    expect(nativeChatRowRendersContent([configWarningBlock])).toBe(false)

    const realWarningBlock = codexWarningBlock('MCP server failed to start')
    expect(isCodexUnstableFeaturesWarningBlock(realWarningBlock)).toBe(false)
    expect(nativeChatRowRendersContent([realWarningBlock])).toBe(true)
    expect(nativeChatNoticeBlock([realWarningBlock])).toEqual(realWarningBlock)

    const proseBlock: NativeChatBlock = {
      type: 'text',
      text: 'Set `suppress_unstable_features_warning = true` in config.toml.'
    }
    expect(isCodexUnstableFeaturesWarningBlock(proseBlock)).toBe(false)
    expect(nativeChatRowRendersContent([proseBlock])).toBe(true)
  })
})
