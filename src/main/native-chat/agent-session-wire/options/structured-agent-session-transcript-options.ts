import { open, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { AgentSessionConversationView } from '../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import { isLegacyAgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { agentSessionProviderHandleChainHead } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import { findAntigravityTranscriptSource } from '../../../antigravity/antigravity-transcript-source-discovery'
import { hostCodexSessionsDirs, resolveSessionFilePath } from '../../session-file-resolver'
import { openTranscriptReadStream } from '../../transcript-filesystem/wsl-transcript-fs-access'
import {
  isZstdTranscriptPath,
  zstdTranscriptStream
} from '../../transcript-streaming/transcript-zstd-decompression'
import {
  parseAntigravityTranscriptLineOptions,
  parseClaudeTranscriptLineOptions,
  parseCodexTranscriptLineOptions,
  type LineOptionsParser,
  type RecordedTranscriptOptions
} from './structured-agent-session-transcript-parsers'

export {
  parseAntigravityTranscriptLineOptions,
  parseClaudeTranscriptLineOptions,
  parseCodexTranscriptLineOptions,
  type RecordedTranscriptOptions
}

const BACKWARD_CHUNK_SIZES = [256 * 1024, 1024 * 1024, 4 * 1024 * 1024, 10 * 1024 * 1024] as const
const HEAD_FALLBACK_BYTES = 128 * 1024
const TRANSCRIPT_LOOKUP_TIMEOUT_MS = 1500
const MAX_CACHE_ENTRIES = 256

const cache = new Map<string, { stamp: string; value: RecordedTranscriptOptions | null }>()

function setCachedOptions(
  filePath: string,
  stamp: string,
  value: RecordedTranscriptOptions | null
): void {
  if (cache.has(filePath)) {
    cache.delete(filePath)
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) {
      cache.delete(oldest)
    }
  }
  cache.set(filePath, { stamp, value })
}

function finalizeCandidate(
  model: string | undefined,
  effort: string | undefined,
  fallbackModel: string | undefined
): RecordedTranscriptOptions | null {
  const resolvedModel = model ?? fallbackModel
  return resolvedModel || effort
    ? { ...(resolvedModel ? { model: resolvedModel } : {}), ...(effort ? { effort } : {}) }
    : null
}

async function readCompressedJsonlOptions(
  filePath: string,
  parser: LineOptionsParser
): Promise<RecordedTranscriptOptions | null> {
  const input = zstdTranscriptStream(openTranscriptReadStream(filePath, {}, 'scan'))
  const lines = createInterface({ input, crlfDelay: Infinity })
  let model: string | undefined
  let effort: string | undefined
  let fallbackModel: string | undefined
  try {
    for await (const line of lines) {
      const parsed = parser.parse(line)
      if (!parsed) {
        continue
      }
      if (parsed.authoritative) {
        model = parsed.model ?? model
        effort = parsed.effort ?? effort
      } else {
        fallbackModel = parsed.model ?? fallbackModel
      }
    }
  } catch {
    return finalizeCandidate(model, effort, fallbackModel)
  } finally {
    lines.close()
    input.destroy()
  }
  return finalizeCandidate(model, effort, fallbackModel)
}

export async function readRecordedOptionsFromJsonlFile(
  filePath: string,
  parser: LineOptionsParser
): Promise<RecordedTranscriptOptions | null> {
  const info = await stat(filePath).catch(() => null)
  if (!info?.isFile() || info.size === 0) {
    return null
  }
  const stamp = `${info.size}:${Math.trunc(info.mtimeMs)}`
  const cached = cache.get(filePath)
  if (cached?.stamp === stamp) {
    return cached.value
  }
  if (isZstdTranscriptPath(filePath)) {
    const result = await readCompressedJsonlOptions(filePath, parser)
    setCachedOptions(filePath, stamp, result)
    return result
  }

  let handle: Awaited<ReturnType<typeof open>> | null = null
  try {
    handle = await open(filePath, 'r')
    let model: string | undefined
    let effort: string | undefined
    let fallbackModel: string | undefined
    let cursor = info.size
    let carry = ''
    const isComplete = () => Boolean(model && (!parser.wantsEffort || effort))
    const absorbNewestFirst = (lines: readonly string[]): void => {
      for (let i = lines.length - 1; i >= 0; i--) {
        const parsed = parser.parse(lines[i]!)
        if (!parsed) {
          continue
        }
        if (parsed.authoritative) {
          model ??= parsed.model
          effort ??= parsed.effort
          if (isComplete()) {
            return
          }
        } else {
          fallbackModel ??= parsed.model
        }
      }
    }
    for (const chunkSize of BACKWARD_CHUNK_SIZES) {
      if (cursor <= 0 || isComplete()) {
        break
      }
      const start = Math.max(0, cursor - chunkSize)
      const length = cursor - start
      const buffer = Buffer.allocUnsafe(length)
      const { bytesRead } = await handle.read(buffer, 0, length, start)
      if (bytesRead <= 0) {
        break
      }
      cursor = start
      const split = (buffer.toString('utf8', 0, bytesRead) + carry).split('\n')
      carry = cursor > 0 ? (split.shift() ?? '') : ''
      absorbNewestFirst(split)
    }
    if (!isComplete() && carry) {
      absorbNewestFirst([carry])
    }
    if (!model && cursor > 0) {
      const headLen = Math.min(cursor, HEAD_FALLBACK_BYTES)
      const buffer = Buffer.allocUnsafe(headLen)
      const { bytesRead } = await handle.read(buffer, 0, headLen, 0)
      if (bytesRead > 0) {
        const lines = buffer.toString('utf8', 0, bytesRead).split('\n')
        if (bytesRead < info.size) {
          lines.pop()
        }
        absorbNewestFirst(lines)
      }
    }
    const result = finalizeCandidate(model, effort, fallbackModel)
    setCachedOptions(filePath, stamp, result)
    return result
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

function legacyHomePath(record: AgentSessionConversationView, variable: string): string {
  return record.accountHome &&
    isLegacyAgentSessionAccountHome(record.accountHome) &&
    record.accountHome.variable === variable
    ? record.accountHome.path.trim()
    : ''
}

export async function readRecordedTranscriptOptions(
  record: AgentSessionConversationView
): Promise<RecordedTranscriptOptions | null> {
  const nativeId = agentSessionProviderHandleChainHead(
    record.providerHandleChain
  )?.handle.nativeId?.trim()
  if (!nativeId) {
    return null
  }
  try {
    if (record.provider === 'codex') {
      const home = legacyHomePath(record, 'CODEX_HOME')
      const preferred = home ? join(home, 'sessions') : ''
      const codexSessionsDirs = preferred
        ? [preferred, ...hostCodexSessionsDirs().filter((dir) => dir !== preferred)]
        : hostCodexSessionsDirs()
      const filePath = await resolveSessionFilePath('codex', nativeId, {
        codexSessionsDirs,
        includeCompressedCodex: true,
        hostOnly: true
      })
      return filePath
        ? await readRecordedOptionsFromJsonlFile(filePath, {
            parse: parseCodexTranscriptLineOptions,
            wantsEffort: true
          })
        : null
    }
    if (record.provider === 'claude') {
      const home = legacyHomePath(record, 'CLAUDE_CONFIG_DIR')
      const filePath = await resolveSessionFilePath('claude', nativeId, {
        ...(home ? { claudeProjectsDir: join(home, 'projects') } : {}),
        cwd: record.launchDirectory,
        hostOnly: true
      })
      return filePath
        ? await readRecordedOptionsFromJsonlFile(filePath, {
            parse: parseClaudeTranscriptLineOptions,
            wantsEffort: false
          })
        : null
    }
    if (record.provider === 'antigravity') {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TRANSCRIPT_LOOKUP_TIMEOUT_MS)
      try {
        const found = await findAntigravityTranscriptSource(record, nativeId, controller.signal)
        if (found.kind !== 'found') {
          return null
        }
        for (let i = found.source.files.length - 1; i >= 0; i--) {
          const result = await readRecordedOptionsFromJsonlFile(found.source.files[i]!, {
            parse: parseAntigravityTranscriptLineOptions,
            wantsEffort: false
          })
          if (result?.model) {
            return result
          }
        }
      } finally {
        clearTimeout(timer)
      }
    }
  } catch {
    return null
  }
  return null
}
