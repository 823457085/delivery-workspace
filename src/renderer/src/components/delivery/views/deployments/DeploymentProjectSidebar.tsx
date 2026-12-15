import React from 'react'
import { Folder, Search } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type {
  DeploymentBinding,
  DeploymentProject,
  NativeDeploymentProject
} from './deployments-types'

export function DeploymentProjectSidebar({
  projects,
  selectedProjectId,
  search,
  loading,
  nativeMap,
  bindingsFor,
  onChangeSearch,
  onSelectProject
}: {
  projects: DeploymentProject[]
  selectedProjectId: string
  search: string
  loading: boolean
  nativeMap: Map<string, NativeDeploymentProject>
  bindingsFor: (projectId: string) => DeploymentBinding[]
  onChangeSearch: (value: string) => void
  onSelectProject: (projectId: string) => void
}): React.JSX.Element {
  return (
    <aside className="flex min-h-0 flex-col border-b border-border bg-muted/15 md:border-r md:border-b-0">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <span className="text-xs font-semibold text-foreground">项目分类</span>
        <span className="font-mono text-3xs text-muted-foreground">{projects.length}</span>
      </div>
      <div className="px-2.5 pb-2">
        <div className="flex h-7 items-center gap-1.5 rounded-md border border-input bg-transparent px-2 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[2px] focus-within:ring-ring/40 dark:bg-input/30">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="搜索项目或仓库"
            className="min-w-0 flex-1 bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground/60"
          />
        </div>
      </div>
      <nav className="scrollbar-sleek min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {projects.map((project) => {
          const cloudCount = nativeMap.get(project.id)?.environments.length ?? 0
          const jenkinsCount = bindingsFor(project.id).length
          const active = project.id === selectedProjectId
          return (
            <button
              key={project.id}
              type="button"
              onClick={() => onSelectProject(project.id)}
              className={cn(
                'flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left transition-colors',
                active
                  ? 'border-border bg-accent text-accent-foreground'
                  : 'border-transparent text-foreground/85 hover:bg-accent/50'
              )}
            >
              <Folder className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium">{project.name}</div>
                <div className="mt-0.5 truncate text-3xs text-muted-foreground">
                  {cloudCount + jenkinsCount} 个环境
                  {cloudCount ? ` · 云效 ${cloudCount}` : ''}
                  {jenkinsCount ? ` · Jenkins ${jenkinsCount}` : ''}
                </div>
              </div>
            </button>
          )
        })}
        {!loading && projects.length === 0 ? (
          <p className="px-2 py-4 text-center text-2xs text-muted-foreground">没有匹配的项目</p>
        ) : null}
      </nav>
    </aside>
  )
}
