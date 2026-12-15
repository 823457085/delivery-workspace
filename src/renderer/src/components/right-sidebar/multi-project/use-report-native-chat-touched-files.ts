import { useContext, useEffect, useMemo, useRef } from 'react'
import {
  normalizeProjectFsPath,
  refreshDeliveryProjectCatalog
} from '@/components/delivery/lib/delivery-project-catalog'
import { createNativeChatFileHref } from '../../../../../shared/native-chat/file-access/native-chat-href-routing'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { buildEditSummaries } from '../../../../../shared/native-chat/tools/native-chat-edit-cards'
import type { NativeChatTurnDiff } from '../../../../../shared/native-chat/tools/native-chat-turn-diffs'
import type { NativeChatSubagentRow } from '../../../../../shared/native-chat/transcript/native-chat-transcript-projection'
import { useNativeChatFileOpen } from '../../native-chat/links/actions/native-chat-link-click-context'
import {
  isNativeChatViewTabOpenAnywhere,
  NativeChatViewTabContext
} from '../../native-chat/pane/ownership/native-chat-view-memory'
import {
  clearNativeChatTouchedFiles,
  deactivateNativeChatTouchedFiles,
  reportNativeChatTouchedFiles
} from './right-sidebar-multi-project-store'

const CATALOG_REFRESH_COOLDOWN_MS = 15_000
let lastCatalogRefreshAt = 0

function refreshCatalogThrottled(): void {
  const now = Date.now()
  if (now - lastCatalogRefreshAt < CATALOG_REFRESH_COOLDOWN_MS) {
    return
  }
  lastCatalogRefreshAt = now
  void refreshDeliveryProjectCatalog(true)
}

const SHELL_TOOL_NAME_RE = /(?:^|[_:/-])(?:bash|shell|exec_command|run_command|terminal)$/i
const SHELL_MUTATION_HINT_RE =
  /(?:\b(?:sed\s+-i|perl\s+-i|tee|cp|mv|rm|mkdir|touch|chmod|git\s+(?:apply|checkout|restore|reset|merge|rebase|cherry-pick|stash|commit|add|rm|mv)|apply_patch|patch|python3?|node|ruby|php|npm|pnpm|yarn|bun)\b|>>?\s*[^\s&|;])/i
const ABS_PATH_TOKEN_RE =
  /(?:^|[\s"'`(=:])(\/(?:Users|home|Volumes|opt|srv|workspace|mnt)\/[^\s"'`<>|;&)\]}]+)/g

function extractShellCommandText(input: unknown): { command: string; cwd: string | null } | null {
  if (typeof input === 'string') {
    return { command: input, cwd: null }
  }
  if (!input || typeof input !== 'object') {
    return null
  }
  const rec = input as Record<string, unknown>
  const rawCmd = rec.command ?? rec.cmd ?? rec.script
  const command = Array.isArray(rawCmd)
    ? rawCmd.map((part) => String(part ?? '')).join(' ')
    : typeof rawCmd === 'string'
      ? rawCmd
      : ''
  const rawCwd = rec.workdir ?? rec.cwd ?? rec.directory
  const cwd = typeof rawCwd === 'string' && rawCwd.trim().startsWith('/') ? rawCwd.trim() : null
  if (!command && !cwd) {
    return null
  }
  return { command, cwd }
}

function collectMessageEditedAndReferencedPaths(
  messages: readonly NativeChatMessage[],
  subagentRows: readonly NativeChatSubagentRow[],
  resolvePath: (raw: string) => string,
  editedOut: Set<string>,
  referencedOut: Set<string>
): void {
  const visit = (message: NativeChatMessage): void => {
    for (const [, summary] of buildEditSummaries(message.blocks)) {
      for (const file of summary.files) {
        const resolved = resolvePath(file.path)
        if (resolved) {
          editedOut.add(resolved)
        }
      }
    }
    for (const block of message.blocks) {
      if (block.type !== 'tool-call' || !SHELL_TOOL_NAME_RE.test(block.name)) {
        continue
      }
      const shell = extractShellCommandText(block.input)
      if (!shell || !SHELL_MUTATION_HINT_RE.test(shell.command)) {
        continue
      }
      if (shell.cwd) {
        referencedOut.add(shell.cwd)
      }
      ABS_PATH_TOKEN_RE.lastIndex = 0
      let match = ABS_PATH_TOKEN_RE.exec(shell.command)
      while (match) {
        const cleaned = match[1].replace(/[.,;:!?]+$/, '')
        if (cleaned) {
          referencedOut.add(cleaned)
        }
        match = ABS_PATH_TOKEN_RE.exec(shell.command)
      }
    }
  }

  for (const message of messages) {
    visit(message)
  }
  for (const row of subagentRows) {
    visit(row.message)
  }
}

export function useReportNativeChatTouchedFiles({
  transcriptKey,
  turnDiffs,
  messages,
  subagentRows,
  enabled,
  isVisible,
  isWorking,
  fallbackWorktreeId
}: {
  transcriptKey: string
  turnDiffs: ReadonlyMap<string, NativeChatTurnDiff>
  messages: readonly NativeChatMessage[]
  subagentRows: readonly NativeChatSubagentRow[]
  enabled: boolean
  isVisible: boolean
  isWorking: boolean
  fallbackWorktreeId?: string | null
}): void {
  const opener = useNativeChatFileOpen()
  const viewTab = useContext(NativeChatViewTabContext)
  const ownerWorktreeId = opener?.worktreeId ?? viewTab?.worktreeId ?? fallbackWorktreeId ?? null
  const worktreeRoot = normalizeProjectFsPath(opener?.worktreePath)
  const tabId = viewTab?.tabId ?? null
  const reporterKey = ownerWorktreeId ? `${ownerWorktreeId}::${tabId ?? transcriptKey}` : null

  const { touchedPaths, referencedPaths } = useMemo(() => {
    if (!enabled) {
      return { touchedPaths: [] as string[], referencedPaths: [] as string[] }
    }
    const edited = new Set<string>()
    const referenced = new Set<string>()
    const resolvePath = (raw: string): string =>
      opener?.resolvePath(createNativeChatFileHref(raw, 'literal')) ?? raw

    for (const diff of turnDiffs.values()) {
      for (const file of diff.files) {
        const resolved = resolvePath(file.path)
        if (resolved) {
          edited.add(resolved)
        }
      }
    }
    collectMessageEditedAndReferencedPaths(messages, subagentRows, resolvePath, edited, referenced)
    return {
      touchedPaths: Array.from(edited),
      referencedPaths: Array.from(referenced)
    }
  }, [enabled, messages, opener, subagentRows, turnDiffs])

  useEffect(() => {
    if (!enabled || !ownerWorktreeId || !reporterKey) {
      return
    }
    reportNativeChatTouchedFiles(
      reporterKey,
      ownerWorktreeId,
      touchedPaths,
      referencedPaths,
      isVisible,
      tabId
    )
  }, [enabled, isVisible, ownerWorktreeId, referencedPaths, reporterKey, tabId, touchedPaths])

  useEffect(() => {
    if (!reporterKey) {
      return
    }
    return () => {
      // React 19 <Activity mode="hidden"> runs effect cleanups when switching to an editor/diff tab.
      // Keep the session's reported projects as long as the chat tab itself remains open.
      if (viewTab && isNativeChatViewTabOpenAnywhere(viewTab)) {
        deactivateNativeChatTouchedFiles(reporterKey)
      } else {
        clearNativeChatTouchedFiles(reporterKey)
      }
    }
  }, [reporterKey, viewTab])

  const wasWorkingRef = useRef(isWorking)
  useEffect(() => {
    const justSettled = wasWorkingRef.current && !isWorking
    wasWorkingRef.current = isWorking
    if (!enabled || !isVisible) {
      return
    }
    if (justSettled) {
      refreshCatalogThrottled()
      return
    }
    if (
      worktreeRoot &&
      (touchedPaths.some((filePath) => {
        const normalized = normalizeProjectFsPath(filePath)
        return (
          normalized.startsWith('/') &&
          normalized !== worktreeRoot &&
          !normalized.startsWith(`${worktreeRoot}/`)
        )
      }) ||
        referencedPaths.some((filePath) => {
          const normalized = normalizeProjectFsPath(filePath)
          return (
            normalized.startsWith('/') &&
            normalized !== worktreeRoot &&
            !normalized.startsWith(`${worktreeRoot}/`)
          )
        }))
    ) {
      refreshCatalogThrottled()
    }
  }, [enabled, isVisible, isWorking, referencedPaths, touchedPaths, worktreeRoot])
}
