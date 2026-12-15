import React from 'react'
import {
  ChevronDown,
  Columns2,
  GitFork,
  Loader2,
  MessageSquarePlus,
  PanelRight
} from 'lucide-react'
import { Button } from '@/components/ui/button'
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
        <Button
          type="button"
          variant="pane-title"
          size="xs"
          data-native-chat-side-chat-btn=""
          aria-label="新建侧边聊天"
          title="新建侧边聊天（支持带上下文分支、右侧空白分屏或悬浮支线）"
          className="h-5 gap-1 rounded px-1.5 text-2xs font-medium"
          onClick={(event) => event.stopPropagation()}
        >
          {sideChat?.opening ? (
            <Loader2 className="size-3 shrink-0 animate-spin" />
          ) : (
            <MessageSquarePlus className="size-3 shrink-0" />
          )}
          <span>侧边聊天</span>
          <ChevronDown className="size-2.5 shrink-0 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={4}
        className="w-[276px] p-1"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem
          disabled={!contextAvailable}
          onSelect={() => {
            void openContextNativeSideChat(sideChat)
          }}
          className="items-start gap-2.5 py-2"
        >
          <GitFork className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">带上下文新建侧边聊天</span>
              <span className="font-mono text-3xs text-muted-foreground">/btw</span>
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
          className="items-start gap-2.5 py-2"
        >
          <MessageSquarePlus className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <span className="block text-xs font-medium text-foreground">
              {agentLabel ? `新建空白 ${agentLabel} 侧边聊天` : '新建空白侧边聊天'}
            </span>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              在右侧分屏并排开启独立对话，互不干扰
            </p>
          </div>
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={onSplitRight} className="items-start gap-2.5 py-2">
          <Columns2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">右侧分屏选择其他智能体</span>
              {splitShortcut ? (
                <span className="font-mono text-3xs text-muted-foreground">{splitShortcut}</span>
              ) : null}
            </div>
            <p className="mt-0.5 text-3xs leading-snug text-muted-foreground">
              打开分屏面板，自由选择不同模型、文件或终端
            </p>
          </div>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onSelect={() => toggleT3SideChatOpen()}
          className="items-start gap-2.5 py-2"
        >
          <PanelRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">悬浮支线问答抽屉</span>
              <span className="font-mono text-3xs text-muted-foreground">⌘⇧B</span>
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
