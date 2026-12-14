import React from 'react'
import { FolderGit2, MessageSquare, Plus } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { Button } from '@/components/ui/button'
import SidebarNav from './chrome/SidebarNav'
import { T3LeftThreadSidebar } from './T3LeftThreadSidebar'
import {
  setLeftSidebarWorkspaceTab,
  useLeftSidebarWorkspaceTab,
  type LeftSidebarWorkspaceTab
} from './t3-thread-state'

export { setLeftSidebarWorkspaceTab, useLeftSidebarWorkspaceTab, type LeftSidebarWorkspaceTab }

export function LeftSidebarModeBar(): React.JSX.Element {
  const tab = useLeftSidebarWorkspaceTab()
  const openModal = appStoreActions.openModal

  return (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-worktree-sidebar-border/70 px-2 pb-2 pt-1">
      <div
        role="tablist"
        aria-label="左侧边栏视图切换"
        className="grid flex-1 grid-cols-2 rounded-md border border-worktree-sidebar-border/80 bg-worktree-sidebar-foreground/[0.04] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sessions'}
          data-left-sidebar-tab="sessions"
          onClick={() => setLeftSidebarWorkspaceTab('sessions')}
          className={cn(
            'flex h-6 items-center justify-center gap-1.5 rounded-[5px] text-xs font-medium transition-colors',
            tab === 'sessions'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-worktree-sidebar-foreground/65 hover:text-worktree-sidebar-foreground'
          )}
        >
          <MessageSquare className="size-3.5 shrink-0" />
          <span>会话</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'projects'}
          data-left-sidebar-tab="projects"
          onClick={() => setLeftSidebarWorkspaceTab('projects')}
          className={cn(
            'flex h-6 items-center justify-center gap-1.5 rounded-[5px] text-xs font-medium transition-colors',
            tab === 'projects'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-worktree-sidebar-foreground/65 hover:text-worktree-sidebar-foreground'
          )}
        >
          <FolderGit2 className="size-3.5 shrink-0" />
          <span>项目</span>
        </button>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="size-7 shrink-0 text-worktree-sidebar-foreground/70 hover:text-worktree-sidebar-foreground"
        title="新建 Agent 任务 / 工作树"
        aria-label="新建 Agent 任务 / 工作树"
        onClick={() => openModal('new-workspace-composer', { telemetrySource: 'sidebar' })}
      >
        <Plus className="size-3.5" />
      </Button>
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
  const showSessions = sidebarBody !== 'agents' && tab === 'sessions'
  return (
    <>
      {activityInbox && sidebarBody === 'agents' ? null : (
        <>
          {sidebarBody !== 'agents' ? <LeftSidebarModeBar /> : null}
          {!showSessions ? <SidebarNav projectScoped={false} /> : null}
        </>
      )}
      {showSessions ? <T3LeftThreadSidebar /> : sections}
    </>
  )
}
