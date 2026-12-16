import React from 'react'
import {
  ChevronDown,
  Columns2,
  GitFork,
  Loader2,
  MessageSquarePlus,
  PanelRight
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { toggleT3SideChatOpen } from '@/components/sidebar/t3-thread-state'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { NativeChatSideChat } from '../../messages/actions/use-native-chat-side-chat'
import {
  openBlankNativeSideChat,
  openContextNativeSideChat
} from './native-chat-side-chat-launcher'

export function NativeChatSideChatButton({
  worktreeId,
  groupId,
  agent,
  executionHostId,
  sideChat,
  onSplitRight
}: {
  worktreeId: string
  groupId: string
  agent?: AgentType
  executionHostId?: ExecutionHostId
  sideChat?: NativeChatSideChat
  onSplitRight: () => void
}): React.JSX.Element {
  const splitShortcut = useOptionalShortcutLabel('terminal.splitRight')
  const agentLabel = agent ? structuredAgentLabel(agent) : null
  const contextAvailable = Boolean(
    sideChat && sideChat.notReadyReason === null && !sideChat.opening
  )
  const contextReason = sideChat?.opening
    ? '正在创建分支聊天...'
    : (sideChat?.notReadyReason ?? '当前智能体暂不支持带上下文分支')

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-native-chat-side-chat-btn=""
          aria-label="新建侧边聊天"
          title="新建侧边聊天（支持带上下文分支、右侧空白分屏或悬浮支线）"
          className="pane-title-pill-trigger group"
          onClick={(event) => event.stopPropagation()}
        >
          {sideChat?.opening ? (
            <Loader2 className="size-3 shrink-0 animate-spin" />
          ) : (
            <PanelRight className="size-3 shrink-0 opacity-85" />
          )}
          <span className="pane-title-pill-label">侧边聊天</span>
          <ChevronDown className="pane-title-pill-chevron size-2.5 shrink-0 opacity-65 transition-transform duration-150 group-data-[state=open]:rotate-180" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-[292px] p-1.5"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem
          disabled={!contextAvailable}
          onSelect={() => {
            void openContextNativeSideChat(sideChat)
          }}
          className="items-start gap-2.5 rounded-md px-2 py-2"
        >
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
            <GitFork className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">带上下文新建侧边聊天</span>
              <span className="rounded border border-border/70 bg-muted/60 px-1 py-px font-mono text-3xs leading-none text-muted-foreground">
                /btw
              </span>
            </div>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              {contextAvailable ? '从最新已完成回复分支，不打断当前运行' : contextReason}
            </p>
          </div>
        </DropdownMenuItem>

        <DropdownMenuItem
          onSelect={() => {
            openBlankNativeSideChat({
              worktreeId,
              groupId,
              agent,
              executionHostId,
              onFallbackSplitRight: onSplitRight
            })
          }}
          className="items-start gap-2.5 rounded-md px-2 py-2"
        >
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
            <MessageSquarePlus className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-xs font-medium text-foreground">
              {agentLabel ? `新建空白 ${agentLabel} 侧边聊天` : '新建空白侧边聊天'}
            </span>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              在右侧分屏并排开启独立对话，互不干扰
            </p>
          </div>
        </DropdownMenuItem>

        <DropdownMenuItem
          onSelect={onSplitRight}
          className="items-start gap-2.5 rounded-md px-2 py-2"
        >
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
            <Columns2 className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">右侧分屏选择其他智能体</span>
              {splitShortcut ? (
                <span className="rounded border border-border/70 bg-muted/60 px-1 py-px font-mono text-3xs leading-none text-muted-foreground">
                  {splitShortcut}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              打开分屏面板，自由选择不同模型、文件或终端
            </p>
          </div>
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1" />

        <DropdownMenuItem
          onSelect={() => toggleT3SideChatOpen()}
          className="items-start gap-2.5 rounded-md px-2 py-2"
        >
          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
            <PanelRight className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">悬浮支线问答抽屉</span>
              <span className="rounded border border-border/70 bg-muted/60 px-1 py-px font-mono text-3xs leading-none text-muted-foreground">
                ⌘⇧B
              </span>
            </div>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              右侧轻量快速提问，不占分屏空间
            </p>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
