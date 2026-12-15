import { useMemo, useState } from 'react'
import { Check, ChevronDown, Copy, Folder, GitBranch, Info, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { useAppStore } from '@/store/index'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import {
  setLeftSidebarWorkspaceTab,
  setWorkspaceMainSurface
} from '@/components/sidebar/t3-thread-state'
import {
  folderBasename,
  normalizeProjectFsPath,
  useDeliveryProjectCatalog
} from '@/components/delivery/lib/delivery-project-catalog'
import { SCRATCH_WORKSPACE_DISPLAY_NAME } from '@/components/delivery/lib/orca-bootstrap'
import {
  resolveQuickSessionPreferredSurface,
  resolveWorktreeIdForQuickChat
} from '@/components/delivery/lib/orca-bridge'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'

type WorkspaceChoice = {
  key: string
  label: string
  path: string
  branch?: string
  kind: 'folder' | 'main' | 'worktree'
  worktreeId?: string
  isScratch?: boolean
}

function shortenDisplayPath(rawPath: string): string {
  const clean = normalizeProjectFsPath(rawPath)
  if (!clean) {
    return ''
  }
  const match = clean.match(/^\/Users\/[^/]+(.*)$/)
  return match ? `~${match[1] || '/'}` : clean
}

function resolveSwitchAgent(agent: AgentType | undefined): TuiAgent {
  if (isTuiAgent(agent)) {
    return agent
  }
  const fallback = useAppStore.getState().settings?.defaultTuiAgent
  return fallback && fallback !== 'blank' ? fallback : 'codex'
}

// Module level so React Compiler does not lower try/catch inside the component body.
async function switchComposerWorkspace(args: {
  choice: WorkspaceChoice
  currentWorktreeId?: string
  terminalTabId: string
  agent?: AgentType
  canReplaceEmptyTab: boolean
  hasMessages: boolean
  isWorking: boolean
  draft?: string
  onClearDraft?: () => void
}): Promise<void> {
  try {
    const targetWorktreeId =
      args.choice.worktreeId ||
      (await resolveWorktreeIdForQuickChat(
        args.choice.isScratch ? undefined : args.choice.path,
        args.choice.isScratch ? undefined : args.choice.label
      ))
    if (!targetWorktreeId) {
      toast.error('无法切换到目标项目工作区', { id: 'workspace-switch-error', duration: 2500 })
      return
    }
    if (targetWorktreeId === args.currentWorktreeId) {
      return
    }
    const state = useAppStore.getState()
    const nextAgent = resolveSwitchAgent(args.agent)
    const trimmedDraft = args.draft?.trim() ?? ''
    const preferredSurface = resolveQuickSessionPreferredSurface(nextAgent, state.settings)

    setWorkspaceMainSurface('orca')
    setLeftSidebarWorkspaceTab('sessions', 'orca')
    state.setActiveView('terminal')
    activateAndRevealWorkspace(targetWorktreeId, { navigationIntent: 'user-open' })
    const outcome = launchAgentInNewTabWithOutcome({
      requestId: createNonSecureContextUuid(),
      agent: nextAgent,
      worktreeId: targetWorktreeId,
      ...(preferredSurface ? { preferredSurface } : {}),
      ...(trimmedDraft ? { prompt: trimmedDraft, promptDelivery: 'draft' } : {}),
      activate: true
    })
    if (!outcome || 'refused' in outcome) {
      toast.error('无法在目标项目开启新对话，已保留当前草稿', {
        id: 'workspace-switch-error',
        duration: 2500
      })
      return
    }

    // Replace untouched empty standalone chats in place; never close multi-pane tabs or chats with images.
    if (args.canReplaceEmptyTab && !args.hasMessages && !args.isWorking) {
      args.onClearDraft?.()
      useAppStore.getState().closeUnifiedTab(args.terminalTabId, {
        preserveWorktreeSelection: true
      })
    }
  } catch {
    toast.error('切换项目工作区失败', { id: 'workspace-switch-error', duration: 2500 })
  }
}

export function NativeChatComposerWorkspacePicker({
  terminalTabId,
  worktreeId,
  checkout,
  kindLabel,
  path,
  agent,
  canReplaceEmptyTab = false,
  hasMessages = false,
  isWorking = false,
  draft,
  onClearDraft,
  hasIdentity,
  textClassName,
  onCopyPath
}: {
  terminalTabId: string
  worktreeId?: string
  checkout: string
  kindLabel: string | null
  path?: string
  agent?: AgentType
  canReplaceEmptyTab?: boolean
  hasMessages?: boolean
  isWorking?: boolean
  draft?: string
  onClearDraft?: () => void
  hasIdentity: boolean
  textClassName: string
  onCopyPath: () => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [switching, setSwitching] = useState(false)
  const allWorktrees = useAllWorktrees()
  const repos = useAppStore((state) => state.repos)
  const { projects: catalogProjects } = useDeliveryProjectCatalog()

  const currentNormalizedPath = normalizeProjectFsPath(path)

  const choices = useMemo<WorkspaceChoice[]>(() => {
    const repoById = new Map(repos.map((repo) => [repo.id, repo]))
    const byPath = new Map<string, WorkspaceChoice>()

    for (const wt of allWorktrees) {
      if (wt.isArchived) {
        continue
      }
      const normalized = normalizeProjectFsPath(wt.path)
      if (!normalized) {
        continue
      }
      const repo = repoById.get(wt.repoId)
      if (repo?.executionHostId && repo.executionHostId !== 'local') {
        continue
      }
      const isFolder = repo?.kind === 'folder'
      const label = isFolder
        ? wt.displayName || repo?.displayName || folderBasename(normalized)
        : repo?.displayName || wt.displayName || folderBasename(normalized)
      const shortBranch = wt.branch ? wt.branch.replace(/^refs\/heads\//, '') : undefined
      byPath.set(normalized, {
        key: `wt:${wt.id}`,
        label,
        path: normalized,
        branch: isFolder ? undefined : shortBranch,
        kind: isFolder ? 'folder' : wt.isMainWorktree ? 'main' : 'worktree',
        worktreeId: wt.id,
        isScratch: isFolder && label === SCRATCH_WORKSPACE_DISPLAY_NAME
      })
    }

    for (const group of catalogProjects) {
      const normalized = normalizeProjectFsPath(group.primaryPath)
      if (!normalized) {
        continue
      }
      const existing = byPath.get(normalized)
      if (existing) {
        byPath.set(normalized, {
          ...existing,
          label: group.name || existing.label,
          branch: existing.branch || group.primaryBranch || undefined
        })
      } else {
        byPath.set(normalized, {
          key: `catalog:${normalized}`,
          label: group.name || folderBasename(normalized),
          path: normalized,
          branch: group.primaryBranch || undefined,
          kind: 'main'
        })
      }
    }

    const list = [...byPath.values()]
    const hasScratch = list.some((item) => item.isScratch)
    if (!hasScratch) {
      list.unshift({
        key: 'scratch:default',
        label: SCRATCH_WORKSPACE_DISPLAY_NAME,
        path: '',
        kind: 'folder',
        isScratch: true
      })
    }

    return list.toSorted((a, b) => {
      const aCurrent =
        (worktreeId && a.worktreeId === worktreeId) ||
        (currentNormalizedPath !== '' && a.path === currentNormalizedPath)
      const bCurrent =
        (worktreeId && b.worktreeId === worktreeId) ||
        (currentNormalizedPath !== '' && b.path === currentNormalizedPath)
      if (aCurrent !== bCurrent) {
        return aCurrent ? -1 : 1
      }
      if (Boolean(a.isScratch) !== Boolean(b.isScratch)) {
        return a.isScratch ? -1 : 1
      }
      return a.label.localeCompare(b.label, 'zh-CN')
    })
  }, [allWorktrees, catalogProjects, currentNormalizedPath, repos, worktreeId])

  const filteredChoices = useMemo(() => {
    const clean = query.trim().toLowerCase()
    if (!clean) {
      return choices
    }
    return choices.filter(
      (item) =>
        item.label.toLowerCase().includes(clean) ||
        item.path.toLowerCase().includes(clean) ||
        (item.branch?.toLowerCase().includes(clean) ?? false)
    )
  }, [choices, query])

  const handleSelect = (choice: WorkspaceChoice): void => {
    const isCurrent =
      (worktreeId && choice.worktreeId === worktreeId) ||
      (currentNormalizedPath !== '' && choice.path === currentNormalizedPath)
    setOpen(false)
    setQuery('')
    if (isCurrent || switching) {
      return
    }
    setSwitching(true)
    void switchComposerWorkspace({
      choice,
      currentWorktreeId: worktreeId,
      terminalTabId,
      agent,
      canReplaceEmptyTab,
      hasMessages,
      isWorking,
      draft,
      onClearDraft
    }).finally(() => setSwitching(false))
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          setQuery('')
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={switching}
          className={
            hasIdentity
              ? 'hidden h-5.5 min-w-0 max-w-60 shrink justify-start gap-1 @sm:flex'
              : 'h-5.5 min-w-0 max-w-60 shrink justify-start gap-1'
          }
          title={path ? `${path}（点击切换项目或工作区）` : '点击切换项目或工作区'}
          aria-label={`切换项目或工作区：${checkout}`}
        >
          <Folder className="size-3 shrink-0" aria-hidden />
          <span className={textClassName}>{checkout}</span>
          {kindLabel && (
            <span
              className={`${textClassName} max-w-[max(0px,calc(100%_-_var(--spacing)*6))] shrink-0 font-normal text-chat-foreground-faint`}
            >
              · {kindLabel}
            </span>
          )}
          <ChevronDown className="size-2.5 shrink-0 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={6} className="w-80 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="搜索项目、分支或路径..."
            value={query}
            onValueChange={setQuery}
          />
          <p
            role="status"
            className="flex items-start gap-1.5 border-b border-border/70 bg-muted/40 px-3 py-1.5 text-2xs text-muted-foreground"
          >
            <Info className="mt-0.5 size-3 shrink-0 opacity-80" aria-hidden />
            <span>
              {hasMessages || isWorking
                ? '当前对话已开始，选择其他项目将在目标目录开启新对话'
                : '选择项目或工作树，直接切换当前对话目录'}
            </span>
          </p>
          <CommandList className="max-h-72">
            {filteredChoices.length === 0 ? (
              <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">
                未找到匹配的项目或工作区
              </CommandEmpty>
            ) : null}
            {filteredChoices.map((choice) => {
              const isCurrent =
                (worktreeId && choice.worktreeId === worktreeId) ||
                (currentNormalizedPath !== '' && choice.path === currentNormalizedPath)
              const shortPath = shortenDisplayPath(choice.path)
              return (
                <CommandItem
                  key={choice.key}
                  value={choice.key}
                  data-current={isCurrent ? 'true' : undefined}
                  selection="palette"
                  onSelect={() => handleSelect(choice)}
                  className="flex items-center gap-2 px-2.5 py-1.5"
                >
                  {choice.isScratch ? (
                    <Sparkles className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  ) : choice.kind === 'worktree' ? (
                    <GitBranch className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  ) : (
                    <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-foreground">
                        {choice.label}
                      </span>
                      {choice.branch ? (
                        <span className="max-w-24 truncate rounded bg-muted px-1 py-0.25 font-mono text-3xs text-muted-foreground">
                          {choice.branch}
                        </span>
                      ) : null}
                    </div>
                    {shortPath ? (
                      <div className="truncate text-3xs text-muted-foreground">{shortPath}</div>
                    ) : choice.isScratch ? (
                      <div className="truncate text-3xs text-muted-foreground">
                        不绑定 Git 项目目录
                      </div>
                    ) : null}
                  </div>
                  {isCurrent ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="复制当前目录路径"
                        title="复制当前目录路径"
                        onClick={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          onCopyPath()
                          setOpen(false)
                        }}
                        className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <Copy className="size-3" />
                      </button>
                      <Check className="size-3.5 text-foreground" aria-hidden />
                    </div>
                  ) : null}
                </CommandItem>
              )
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
