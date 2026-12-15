import { stripDeliveryPromptBoilerplateInline } from '../../delivery/strip-delivery-prompt-boilerplate'

/** Share name precedence across surfaces: host user rename, legacy tab alias, host-saved name, host row label. */
export function structuredChatDisplayName(
  customLabel: string | null | undefined,
  conversationName: string | null | undefined,
  fallback: string,
  conversationNameSource?: 'user'
): string {
  const rawSavedName = conversationName?.trim() || ''
  const savedName =
    conversationNameSource === 'user'
      ? rawSavedName
      : stripDeliveryPromptBoilerplateInline(rawSavedName) || rawSavedName
  if (conversationNameSource === 'user' && savedName) {
    return savedName
  }
  const cleanFallback = stripDeliveryPromptBoilerplateInline(fallback) || fallback.trim()
  return customLabel?.trim() || savedName || cleanFallback
}

/** Unnamed Claude/Codex rows use chat labels; other unnamed agents retain provider titles. */
export function historyRowFallsBackToChatLabel(rowAgent: string): boolean {
  return rowAgent === 'claude' || rowAgent === 'codex'
}
