import type { NativeChatBlock } from '../../native-chat-types'

const CODEX_UNSTABLE_FEATURES_WARNING_KINDS = new Set([
  'notification:warning',
  'notification:configWarning'
])

const UNSTABLE_FEATURES_WARNING_PREFIX =
  /^(?:⚠\s*)?(?:Under-development|Experimental) features enabled:/m

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Codex's recurring startup reminder when an under-development feature flag is enabled. */
export function isCodexUnstableFeaturesWarningText(text: string): boolean {
  return (
    text.includes('suppress_unstable_features_warning') ||
    UNSTABLE_FEATURES_WARNING_PREFIX.test(text)
  )
}

export function isCodexUnstableFeaturesWarningPayload(payload: unknown): boolean {
  if (!isRecord(payload)) {
    return false
  }
  const text = [payload.message, payload.summary, payload.details]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join('\n')
  return text.length > 0 && isCodexUnstableFeaturesWarningText(text)
}

export function isCodexUnstableFeaturesWarningBlock(block: NativeChatBlock): boolean {
  return (
    block.type === 'text' &&
    block.providerFrame?.provider === 'codex' &&
    CODEX_UNSTABLE_FEATURES_WARNING_KINDS.has(block.providerFrame.kind) &&
    isCodexUnstableFeaturesWarningText(block.text)
  )
}
