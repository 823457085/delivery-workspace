import React, { useMemo } from 'react'
import {
  Bot,
  Folder,
  FolderOpen,
  FolderTree,
  Gauge,
  LayoutGrid,
  List,
  LoaderCircle,
  MessageSquarePlus,
  PanelRight,
  RefreshCw,
  Search,
  Sparkles,
  X,
  Zap
} from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { T3Select, type T3SelectOption } from '@/components/ui/T3Select'
import {
  AI_VAULT_AGENT_LABELS,
  type AiVaultAgent
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { launchScratchOrcaChat, openDeliveryLocalPath } from '../delivery/lib/orca-bridge'
import {
  setT3ThreadLayoutMode,
  type ThreadLayoutMode,
  type ThreadProjectMeta
} from './t3-thread-state'

export function T3SidebarFilterBar({
  query,
  layoutMode,
  loading,
  totalCount,
  agentFilter,
  projectFilter,
  availableAgents,
  availableProjects,
  onQueryChange,
  onAgentFilterChange,
  onProjectFilterChange,
  onRefresh,
  onOpenMultiModel
}: {
  query: string
  layoutMode: ThreadLayoutMode
  loading: boolean
  totalCount: number
  agentFilter: 'all' | AiVaultAgent
  projectFilter: string
  availableAgents: readonly [AiVaultAgent, number][]
  availableProjects: readonly (ThreadProjectMeta & { count: number })[]
  onQueryChange: (value: string) => void
  onAgentFilterChange: (value: 'all' | AiVaultAgent) => void
  onProjectFilterChange: (value: string) => void
  onRefresh: () => void
  onOpenMultiModel: () => void
}): React.JSX.Element {
  const projectOptions = useMemo<T3SelectOption[]>(
    () => [
      {
        value: 'all',
        label: '全部项目',
        badge: availableProjects.length,
        icon: <Folder className="size-3.5" />
      },
      ...availableProjects.map((proj) => ({
        value: proj.key,
        label: proj.name,
        badge: proj.count,
        icon: <Folder className="size-3.5 opacity-75" />
      }))
    ],
    [availableProjects]
  )

  const agentOptions = useMemo<T3SelectOption[]>(
    () => [
      {
        value: 'all',
        label: '全部',
        badge: totalCount,
        icon: <Bot className="size-3.5" />
      },
      ...availableAgents.map(([agent, count]) => ({
        value: agent,
        label: AI_VAULT_AGENT_LABELS[agent] ?? agent,
        badge: count
      }))
    ],
    [availableAgents, totalCount]
  )

  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-b border-worktree-sidebar-border/60 px-2 py-2">
      <div className="flex items-center gap-1">
        <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-worktree-sidebar-border/60 bg-worktree-sidebar-foreground/[0.04] px-2 transition-colors focus-within:border-foreground/25 focus-within:bg-background/60">
          <Search className="size-3.5 shrink-0 text-worktree-sidebar-foreground/45" />
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="搜索会话、项目、分支..."
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-worktree-sidebar-foreground/45"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="rounded p-0.5 text-worktree-sidebar-foreground/50 hover:text-foreground"
              aria-label="清空搜索"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          title={
            layoutMode === 'timeline'
              ? '切换为按项目分组（T3 分组模式）'
              : '切换为时间流（T3 默认）'
          }
          onClick={() => setT3ThreadLayoutMode(layoutMode === 'timeline' ? 'grouped' : 'timeline')}
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground',
            layoutMode === 'grouped' && 'bg-worktree-sidebar-foreground/10 text-foreground'
          )}
        >
          {layoutMode === 'timeline' ? (
            <FolderTree className="size-3.5" />
          ) : (
            <List className="size-3.5" />
          )}
        </button>
        <button
          type="button"
          title="同指令多模型并行对比（T3 Race）"
          data-t3-multi-model-btn=""
          onClick={onOpenMultiModel}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <Zap className="size-3.5" />
        </button>
        <button
          type="button"
          title="新建无项目临时会话（T3 Scratch Thread）"
          onClick={() => void launchScratchOrcaChat()}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <Sparkles className="size-3.5" />
        </button>
        <button
          type="button"
          title="刷新会话历史"
          onClick={onRefresh}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          {loading ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        {availableProjects.length > 1 ? (
          <T3Select
            value={projectFilter}
            options={projectOptions}
            onValueChange={onProjectFilterChange}
            ariaLabel="按项目筛选会话"
            searchPlaceholder="搜索项目..."
            searchable
            variant="compact"
            className="min-w-0 flex-1 border-worktree-sidebar-border/60 bg-worktree-sidebar-foreground/[0.03] hover:bg-worktree-sidebar-foreground/[0.07]"
            contentClassName="w-[260px]"
          />
        ) : null}
        <T3Select
          value={agentFilter}
          options={agentOptions}
          onValueChange={(v) => onAgentFilterChange(v as 'all' | AiVaultAgent)}
          ariaLabel="按来源筛选会话"
          searchable={false}
          variant="compact"
          align="end"
          className={cn(
            'shrink-0 border-worktree-sidebar-border/60 bg-worktree-sidebar-foreground/[0.03] hover:bg-worktree-sidebar-foreground/[0.07]',
            availableProjects.length > 1 ? 'w-[104px]' : 'flex-1'
          )}
          contentClassName="w-[176px]"
        />
      </div>
    </div>
  )
}

export function T3SidebarUtilityFooter({
  activeWorktreePath,
  sideChatOpen,
  onToggleSideChat
}: {
  activeWorktreePath?: string | null
  sideChatOpen: boolean
  onToggleSideChat: () => void
}): React.JSX.Element {
  return (
    <div className="flex shrink-0 items-center justify-between border-t border-worktree-sidebar-border/70 px-2 py-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="打开交付工作台（指挥台 / 团队群聊 / Jira / 部署 / 接口）"
          onClick={() => useAppStore.getState().openDeliveryPage()}
          className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <LayoutGrid className="size-3.5" />
          <span>交付台</span>
        </button>
        <button
          type="button"
          title="Side Chat 支线提问（⌘⇧B，不污染主上下文）"
          data-t3-side-chat-btn=""
          onClick={onToggleSideChat}
          className={cn(
            'flex h-6 items-center gap-1 rounded px-1.5 text-[11px] transition-colors',
            sideChatOpen
              ? 'bg-worktree-sidebar-accent font-medium text-worktree-sidebar-accent-foreground'
              : 'text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground'
          )}
        >
          <MessageSquarePlus className="size-3.5" />
          <span>支线</span>
        </button>
        <button
          type="button"
          title="查看多模型真实额度与团队群聊"
          onClick={() => {
            const s = useAppStore.getState()
            s.setDeliveryModule('team-chat')
            s.openDeliveryPage()
          }}
          className="flex size-6 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <Gauge className="size-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-0.5">
        {activeWorktreePath ? (
          <button
            type="button"
            title="在访达中打开当前工作区目录"
            onClick={() => void openDeliveryLocalPath(activeWorktreePath)}
            className="flex size-6 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
          >
            <FolderOpen className="size-3.5" />
          </button>
        ) : null}
        <button
          type="button"
          title="切换右侧代码 / Git Diff 面板"
          onClick={() => {
            const s = useAppStore.getState()
            if (s.rightSidebarTab === 'vault') {
              s.setRightSidebarTab('source-control')
            }
            s.toggleRightSidebar()
          }}
          className="flex size-6 items-center justify-center rounded text-worktree-sidebar-foreground/65 hover:bg-worktree-sidebar-foreground/8 hover:text-foreground"
        >
          <PanelRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
