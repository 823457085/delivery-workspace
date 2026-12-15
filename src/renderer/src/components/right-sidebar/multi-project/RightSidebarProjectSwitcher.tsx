import React from 'react'
import { GitBranch, Layers, Loader2 } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { RightSidebarProjectItem } from './right-sidebar-multi-project-resolver'
import { RIGHT_SIDEBAR_ALL_SESSION_PROJECTS } from './right-sidebar-multi-project-store'

type RightSidebarProjectSwitcherProps = {
  mode: 'explorer' | 'source-control'
  sessionProjects: readonly RightSidebarProjectItem[]
  inspectedTarget: string | null
  loadingPath: string | null
  onSelectProject: (item: RightSidebarProjectItem) => void
  onSelectAll: () => void
  onOpenAllChanges: () => void
}

function getBadgeCount(item: RightSidebarProjectItem): number {
  if (item.gitChangeCount !== null && item.gitChangeCount > 0) {
    return item.gitChangeCount
  }
  return item.touchedFileCount
}

function formatTooltipLines(item: RightSidebarProjectItem): string[] {
  const lines = [item.branch ? `${item.displayName} (${item.branch})` : item.displayName]
  if (item.touchedFileCount > 0) {
    lines.push(`本会话修改 ${item.touchedFileCount} 个文件`)
  }
  if (item.gitChangeCount !== null && item.gitChangeCount > 0) {
    lines.push(`Git 未提交变更 ${item.gitChangeCount} 个`)
  }
  lines.push(item.path)
  return lines
}

function ProjectPill({
  item,
  active,
  loading,
  onClick
}: {
  item: RightSidebarProjectItem
  active: boolean
  loading: boolean
  onClick: () => void
}): React.JSX.Element {
  const count = getBadgeCount(item)
  const tooltipLines = formatTooltipLines(item)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={loading}
          aria-pressed={active}
          className={cn(
            'inline-flex max-w-[168px] items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-4 transition-colors',
            active
              ? 'border-border bg-accent font-medium text-foreground shadow-2xs'
              : 'border-transparent bg-muted/45 text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          )}
        >
          {loading ? (
            <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
          ) : (
            <span
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                active ? 'bg-primary' : item.dirty ? 'bg-amber-500/85' : 'bg-muted-foreground/45'
              )}
            />
          )}
          <span className="min-w-0 truncate">{item.displayName}</span>
          {item.isPrimary ? (
            <span className="shrink-0 rounded bg-background/60 px-1 text-[9px] text-muted-foreground">
              主
            </span>
          ) : null}
          {count > 0 ? (
            <span
              className={cn(
                'shrink-0 tabular-nums text-[10px]',
                active ? 'text-foreground/85' : 'text-amber-500/90'
              )}
            >
              {count}
            </span>
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-[320px] space-y-0.5 text-[11px]">
        {tooltipLines.map((line, index) => (
          <div
            key={`${item.path}:${index}`}
            className={cn(
              index === 0 ? 'font-medium text-foreground' : 'text-muted-foreground',
              index === tooltipLines.length - 1 ? 'break-all font-mono text-[10px]' : ''
            )}
          >
            {line}
          </div>
        ))}
      </TooltipContent>
    </Tooltip>
  )
}

export function RightSidebarProjectSwitcher({
  mode,
  sessionProjects,
  inspectedTarget,
  loadingPath,
  onSelectProject,
  onSelectAll,
  onOpenAllChanges
}: RightSidebarProjectSwitcherProps): React.JSX.Element | null {
  if (sessionProjects.length <= 1) {
    return null
  }

  const isAllActive =
    mode === 'source-control' &&
    (inspectedTarget === null || inspectedTarget === RIGHT_SIDEBAR_ALL_SESSION_PROJECTS)
  const effectiveSelectedPath =
    inspectedTarget && inspectedTarget !== RIGHT_SIDEBAR_ALL_SESSION_PROJECTS
      ? inspectedTarget
      : (sessionProjects[0]?.path ?? null)

  return (
    <div
      data-right-sidebar-multi-project="bar"
      className="flex shrink-0 flex-col gap-1.5 border-b border-border/60 bg-sidebar/60 px-2 py-1.5"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[10px] font-medium text-muted-foreground">
          本会话改动 {sessionProjects.length} 个项目
        </span>
        {mode === 'explorer' ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onOpenAllChanges}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <GitBranch className="size-3 shrink-0" />
                <span>看全部改动</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end">
              在源代码管理中同时查看本会话全部 {sessionProjects.length} 个项目的 Git 改动
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {mode === 'source-control' ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onSelectAll}
                aria-pressed={isAllActive}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-4 transition-colors',
                  isAllActive
                    ? 'border-border bg-accent font-medium text-foreground shadow-2xs'
                    : 'border-transparent bg-muted/45 text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                )}
              >
                <Layers className="size-3 shrink-0" />
                <span>全部</span>
                <span className="tabular-nums text-[10px] opacity-80">
                  {sessionProjects.length}
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start">
              同时展开查看本会话全部 {sessionProjects.length} 个项目的 Git 变更
            </TooltipContent>
          </Tooltip>
        ) : null}

        {sessionProjects.map((item) => (
          <ProjectPill
            key={item.path}
            item={item}
            active={!isAllActive && effectiveSelectedPath === item.path}
            loading={loadingPath === item.path}
            onClick={() => onSelectProject(item)}
          />
        ))}
      </div>
    </div>
  )
}
