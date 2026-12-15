import React, { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderGit2,
  GitBranch,
  MessageSquarePlus,
  Users
} from 'lucide-react'
import type { DeliveryProjectGroup } from '../delivery/lib/delivery-project-catalog'
import { openProjectInOrcaWorkspace, openUnifiedTeamChat } from '../delivery/lib/orca-bridge'
import { openUnifiedNewSessionModal } from './unified-new-session-state'
import { SidebarActionTooltip } from './SidebarActionTooltip'

export function ProjectCatalogRow({
  group,
  expanded,
  onToggleExpand,
  onOpenGitInspector
}: {
  group: DeliveryProjectGroup
  expanded: boolean
  onToggleExpand: () => void
  onOpenGitInspector: () => void
}): React.JSX.Element {
  const [showAllCheckouts, setShowAllCheckouts] = useState(false)
  const hasMultiple = group.checkouts.length > 1
  const visibleCheckouts = showAllCheckouts ? group.checkouts : group.checkouts.slice(0, 12)
  const hiddenCheckoutCount = group.checkouts.length - visibleCheckouts.length

  return (
    <div className="flex flex-col">
      <div
        data-project-catalog-row={group.name}
        className="group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-worktree-sidebar-foreground/[0.06]"
      >
        {hasMultiple ? (
          <button
            type="button"
            onClick={onToggleExpand}
            title={`展开全部 ${group.checkouts.length} 个本地工作目录`}
            className="flex size-4 shrink-0 items-center justify-center rounded text-worktree-sidebar-foreground/50 hover:text-foreground"
          >
            {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="flex size-4 shrink-0 items-center justify-center text-worktree-sidebar-foreground/45 transition-colors group-hover:text-worktree-sidebar-foreground/70"
          >
            <Folder className="size-3" />
          </span>
        )}

        <button
          type="button"
          onClick={() => void openProjectInOrcaWorkspace(group.primaryPath, group.name)}
          title={`${group.name}\n${group.primaryPath}`}
          className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
        >
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[12.5px] font-medium text-foreground">{group.name}</span>
            {!group.clean ? (
              <span title="有未提交变更" className="size-1.5 shrink-0 rounded-full bg-amber-500" />
            ) : null}
          </span>
          <span className="flex items-center gap-1.5 text-[10.5px] text-worktree-sidebar-foreground/55">
            <GitBranch className="size-2.5 shrink-0 opacity-70" />
            <span className="truncate font-mono">{group.primaryBranch}</span>
            {hasMultiple ? (
              <span className="shrink-0 rounded bg-worktree-sidebar-foreground/8 px-1 font-mono text-[9.5px]">
                {group.checkouts.length} 目录
              </span>
            ) : null}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <SidebarActionTooltip label="新建单聊会话">
            <button
              type="button"
              aria-label="新建单聊会话"
              onClick={() =>
                openUnifiedNewSessionModal({
                  mode: 'chat',
                  projectPath: group.primaryPath,
                  projectName: group.name
                })
              }
              className="flex size-5 cursor-pointer items-center justify-center rounded text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-foreground"
            >
              <MessageSquarePlus className="size-3" />
            </button>
          </SidebarActionTooltip>
          <SidebarActionTooltip label="发起团队群聊">
            <button
              type="button"
              aria-label="发起团队群聊"
              onClick={() =>
                openUnifiedTeamChat({ createNew: true, workspacePath: group.primaryPath })
              }
              className="flex size-5 cursor-pointer items-center justify-center rounded text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-foreground"
            >
              <Users className="size-3" />
            </button>
          </SidebarActionTooltip>
          <SidebarActionTooltip label="在项目与 Git 中审查">
            <button
              type="button"
              aria-label="在项目与 Git 中审查"
              onClick={onOpenGitInspector}
              className="flex size-5 cursor-pointer items-center justify-center rounded text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-foreground"
            >
              <FolderGit2 className="size-3" />
            </button>
          </SidebarActionTooltip>
        </div>
      </div>

      {expanded && hasMultiple ? (
        <div className="ml-4 mt-0.5 mb-1 flex flex-col gap-0.5 border-l border-worktree-sidebar-border/60 pl-2">
          {visibleCheckouts.map((co) => (
            <div
              key={co.path}
              className="group/co flex items-center justify-between gap-1.5 rounded px-1.5 py-1 hover:bg-worktree-sidebar-foreground/[0.06]"
            >
              <button
                type="button"
                title={co.path}
                onClick={() =>
                  void openProjectInOrcaWorkspace(co.path, `${group.name} (${co.branch})`)
                }
                className="flex min-w-0 flex-1 flex-col text-left"
              >
                <span className="flex items-center gap-1 font-mono text-[11px] text-foreground/85">
                  <span className="truncate">{co.branch}</span>
                  {!co.clean ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                  ) : null}
                </span>
                <span className="truncate font-mono text-[9.5px] text-worktree-sidebar-foreground/50">
                  {co.folderName}
                </span>
              </button>
              <SidebarActionTooltip label="在此分支目录新建会话">
                <button
                  type="button"
                  aria-label="在此分支目录新建会话"
                  onClick={() =>
                    openUnifiedNewSessionModal({
                      mode: 'chat',
                      projectPath: co.path,
                      projectName: `${group.name} (${co.branch})`
                    })
                  }
                  className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-worktree-sidebar-foreground/60 opacity-0 transition-colors hover:bg-worktree-sidebar-foreground/18 hover:text-foreground group-hover/co:opacity-100"
                >
                  <MessageSquarePlus className="size-3" />
                </button>
              </SidebarActionTooltip>
            </div>
          ))}
          {hiddenCheckoutCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowAllCheckouts(true)}
              className="rounded px-1.5 py-1 text-left text-[10.5px] text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/[0.06] hover:text-foreground"
            >
              展开其余 {hiddenCheckoutCount} 个目录
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
