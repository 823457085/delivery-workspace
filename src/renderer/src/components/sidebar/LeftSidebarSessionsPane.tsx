import React, { useEffect, useMemo } from 'react'
import { FolderGit2, MessageSquare, Plus, Users } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { useAppStore } from '@/store/index'
import { countSidebarLiveExecutions } from './t3-thread-live-state'
import { bootstrapOrcaWorkspacesFromDelivery } from '../delivery/lib/orca-bootstrap'
import { useTeamChatState } from '../delivery/lib/team-chat-store'
import { T3LeftThreadSidebar } from './T3LeftThreadSidebar'
import { LeftSidebarTeamPane } from './LeftSidebarTeamPane'
import { LeftSidebarProjectsPane } from './LeftSidebarProjectsPane'
import { openUnifiedNewSessionModal } from './unified-new-session-state'
import { SidebarActionTooltip } from './SidebarActionTooltip'
import {
  setLeftSidebarWorkspaceTab,
  useLeftSidebarWorkspaceTab,
  type LeftSidebarWorkspaceTab
} from './t3-thread-state'

export { setLeftSidebarWorkspaceTab, useLeftSidebarWorkspaceTab, type LeftSidebarWorkspaceTab }

export function LeftSidebarModeBar(): React.JSX.Element {
  const tab = useLeftSidebarWorkspaceTab()
  const teamStore = useTeamChatState()
  const agentStatusByPaneKey = useAppStore((s) => s.agentStatusByPaneKey)
  const { workingCount, attentionCount } = useMemo(
    () => countSidebarLiveExecutions(agentStatusByPaneKey),
    [agentStatusByPaneKey]
  )
  const hasActiveTeamRoom = useMemo(
    () =>
      teamStore.rooms.some(
        (r) => r.state === 'running' || r.state === 'queued' || Boolean(r.activeMember)
      ),
    [teamStore.rooms]
  )

  return (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-worktree-sidebar-border/70 px-2 pb-2 pt-1">
      <div
        role="tablist"
        aria-label="左侧边栏视图切换"
        className="grid flex-1 grid-cols-3 rounded-md border border-worktree-sidebar-border/80 bg-worktree-sidebar-foreground/[0.04] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sessions'}
          data-left-sidebar-tab="sessions"
          onClick={() => {
            setLeftSidebarWorkspaceTab('sessions', 'orca')
            useAppStore.getState().setActiveView('terminal')
          }}
          className={cn(
            'flex h-6 items-center justify-center gap-1 rounded-[5px] text-[11.5px] font-medium transition-colors',
            tab === 'sessions'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-worktree-sidebar-foreground/65 hover:text-worktree-sidebar-foreground'
          )}
        >
          <MessageSquare className="size-3 shrink-0" />
          <span>会话</span>
          {attentionCount > 0 ? (
            <span className="inline-flex min-w-3.5 items-center justify-center rounded-full bg-agent-question/15 px-1 font-mono text-3xs font-semibold text-agent-question-text">
              {attentionCount}
            </span>
          ) : workingCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-3xs font-semibold text-agent-working-text">
              <AgentWorkingSpinner size={8} />
              <span>{workingCount}</span>
            </span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'team'}
          data-left-sidebar-tab="team"
          onClick={() => {
            setLeftSidebarWorkspaceTab('team', 'team')
            useAppStore.getState().setActiveView('terminal')
          }}
          className={cn(
            'relative flex h-6 items-center justify-center gap-1 rounded-[5px] text-[11.5px] font-medium transition-colors',
            tab === 'team'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-worktree-sidebar-foreground/65 hover:text-worktree-sidebar-foreground'
          )}
        >
          <Users className="size-3 shrink-0" />
          <span>群聊</span>
          {hasActiveTeamRoom ? (
            <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-agent-working" />
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'projects'}
          data-left-sidebar-tab="projects"
          onClick={() => setLeftSidebarWorkspaceTab('projects')}
          className={cn(
            'flex h-6 items-center justify-center gap-1 rounded-[5px] text-[11.5px] font-medium transition-colors',
            tab === 'projects'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-worktree-sidebar-foreground/65 hover:text-worktree-sidebar-foreground'
          )}
        >
          <FolderGit2 className="size-3 shrink-0" />
          <span>项目</span>
        </button>
      </div>
      <SidebarActionTooltip label="新建对话 / 团队群聊 / 多模型对比" side="bottom">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          data-left-sidebar-new-btn=""
          className="size-7 shrink-0 cursor-pointer text-worktree-sidebar-foreground/75 hover:bg-worktree-sidebar-foreground/15 hover:text-foreground"
          aria-label="新建对话 / 团队群聊 / 多模型对比"
          onClick={() => openUnifiedNewSessionModal({ mode: tab === 'team' ? 'team' : 'chat' })}
        >
          <Plus className="size-3.5" />
        </Button>
      </SidebarActionTooltip>
    </div>
  )
}

export function LeftSidebarWorkspaceContent({
  activityInbox,
  sidebarBody,
  sections
}: {
  activityInbox: boolean
  sidebarBody: string
  sections: React.ReactNode
}): React.JSX.Element {
  const tab = useLeftSidebarWorkspaceTab()
  const startupWorktreeRefreshCompleted = useAppStore((s) => s.startupWorktreeRefreshCompleted)
  const isAgentsBody = sidebarBody === 'agents'

  useEffect(() => {
    if (startupWorktreeRefreshCompleted) {
      void bootstrapOrcaWorkspacesFromDelivery()
    }
  }, [startupWorktreeRefreshCompleted])

  return (
    <TooltipProvider delayDuration={180} skipDelayDuration={250}>
      {activityInbox && isAgentsBody ? null : !isAgentsBody ? <LeftSidebarModeBar /> : null}
      {isAgentsBody ? (
        sections
      ) : tab === 'sessions' ? (
        <T3LeftThreadSidebar />
      ) : tab === 'team' ? (
        <LeftSidebarTeamPane />
      ) : (
        <LeftSidebarProjectsPane nativeSections={sections} />
      )}
    </TooltipProvider>
  )
}
