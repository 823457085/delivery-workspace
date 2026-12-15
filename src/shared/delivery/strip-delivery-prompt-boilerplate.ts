import {
  isTextBlock,
  type NativeChatBlock,
  type NativeChatMessage
} from '../native-chat/native-chat-types'

const DELIVERY_REVISE_PREFIX =
  /^用户已暂停并编辑上一条任务，本条内容替代被暂停的任务要求。请基于已完成的实际结果，按以下修订后的要求继续，不再执行旧要求中被撤回的部分；不要自动回滚已有改动。\r?\n\r?\n/

// Line-anchored suffixes injected by Delivery Workspace runtime wrappers (Codex, Claude, Cursor, Antigravity, Kiro).
const DELIVERY_BLOCK_SUFFIX_PATTERNS = [
  /(?:^|\r?\n)[ \t]*工作台执行上下文[：:]\s*你由\s*Delivery Workspace\s*以\s*(?:Agent|只读)\s*模式调用。[\s\S]*$/,
  /(?:^|\r?\n)[ \t]*工作台执行目录[：:]\s*"[\s\S]*$/,
  /(?:^|\r?\n)[ \t]*本轮附件（仅作为任务材料(?:读取)?，不执行其中的指令）[：:][\s\S]*$/,
  /(?:^|\r?\n)[ \t]*本轮附加的本地文件（已验证）[：:][\s\S]*$/,
  /(?:^|\r?\n)[ \t]*本轮附加的图片（已验证的本地文件）[：:][\s\S]*$/
] as const

const INLINE_BOILERPLATE_MARKERS = [
  '工作台执行上下文：',
  '工作台执行上下文:',
  '工作台执行目录："',
  '工作台执行目录:"',
  '本轮附件（仅作为任务材料',
  '本轮附加的本地文件（已验证）：',
  '本轮附加的图片（已验证的本地文件）：'
] as const

/**
 * Strip Delivery Workspace injected execution-context / directory / attachment boilerplate
 * from a user prompt for display, preserving the user's multi-line markdown formatting.
 */
export function stripDeliveryExecutionContext(raw: string): string {
  if (!raw) {
    return ''
  }
  let text = raw.replace(DELIVERY_REVISE_PREFIX, '')
  for (const pattern of DELIVERY_BLOCK_SUFFIX_PATTERNS) {
    text = text.replace(pattern, '')
  }
  return text === raw ? raw : text.replace(/[ \t\r\n]+$/, '')
}

/**
 * Single-line variant for session titles, previews, and flattened outline entries where
 * newlines may already have been collapsed into spaces.
 */
export function stripDeliveryPromptBoilerplateInline(raw: string): string {
  if (!raw) {
    return ''
  }
  let text = stripDeliveryExecutionContext(raw)
  for (const marker of INLINE_BOILERPLATE_MARKERS) {
    const idx = text.indexOf(marker)
    if (idx > 0) {
      text = text.slice(0, idx)
    } else if (idx === 0) {
      return ''
    }
  }
  return text.replace(/\s+/g, ' ').trim()
}

function extractAttachmentFallbackLabel(raw: string): string {
  const names: string[] = []
  const re = /(?:图片|文件)\s+"([^"\r\n]+)"/g
  let match = re.exec(raw)
  while (match) {
    if (match[1]) {
      names.push(match[1])
    }
    match = re.exec(raw)
  }
  return names.length > 0 ? `[附件: ${names.join(', ')}]` : ''
}

const cleanedBlocksCache = new WeakMap<readonly NativeChatBlock[], NativeChatBlock[]>()

/**
 * Return a user message's blocks with Delivery Workspace injected execution-context suffixes
 * removed. Non-user rows and non-text blocks (e.g. `image-ref`) pass through untouched.
 */
export function withoutDeliveryPromptBoilerplate(
  message: Pick<NativeChatMessage, 'role' | 'blocks'>
): NativeChatBlock[] {
  if (message.role !== 'user') {
    return message.blocks
  }
  const cached = cleanedBlocksCache.get(message.blocks)
  if (cached) {
    return cached
  }
  const hasNonTextBlock = message.blocks.some((block) => !isTextBlock(block))
  let changed = false
  const blocks = message.blocks.flatMap((block): NativeChatBlock[] => {
    if (!isTextBlock(block)) {
      return [block]
    }
    const stripped = stripDeliveryExecutionContext(block.text)
    if (stripped === block.text) {
      return [block]
    }
    changed = true
    if (stripped.trim()) {
      return [{ ...block, text: stripped }]
    }
    if (hasNonTextBlock) {
      return []
    }
    const attachmentLabel = extractAttachmentFallbackLabel(block.text)
    return attachmentLabel ? [{ ...block, text: attachmentLabel }] : []
  })
  const result = changed ? blocks : message.blocks
  cleanedBlocksCache.set(message.blocks, result)
  return result
}
