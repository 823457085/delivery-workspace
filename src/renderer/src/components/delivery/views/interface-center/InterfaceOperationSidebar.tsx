import React from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { DeliveryEmpty } from '../../components/DeliveryPrimitives'

export type ApiGroup = { name: string; count: number }
export type ApiProject = {
  id: string
  name: string
  description: string
  version: string
  openapi: string
  operationCount: number
  groups: ApiGroup[]
  source?: { kind: string; label: string }
  updatedAt?: string
}
export type ApiOperation = {
  key: string
  method: string
  path: string
  summary: string
  description: string
  tags: string[]
  deprecated: boolean
}

export function InterfaceOperationSidebar({
  projects,
  selectedProjId,
  groups,
  operations,
  selectedOpKey,
  selectedTag,
  methodFilter,
  query,
  loading,
  onSelectProject,
  onChangeQuery,
  onChangeMethod,
  onChangeTag,
  onSelectOp
}: {
  projects: ApiProject[]
  selectedProjId: string
  groups: ApiGroup[]
  operations: ApiOperation[]
  selectedOpKey?: string
  selectedTag: string
  methodFilter: string
  query: string
  loading: boolean
  onSelectProject: (id: string) => void
  onChangeQuery: (q: string) => void
  onChangeMethod: (m: string) => void
  onChangeTag: (t: string) => void
  onSelectOp: (op: ApiOperation) => void
}): React.JSX.Element {
  return (
    <>
      <div className="flex w-[220px] shrink-0 flex-col border-r border-border bg-background">
        <div className="border-b border-border px-3 py-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
          接口项目 ({projects.length})
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectProject(p.id)}
              className={cn(
                'flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors',
                selectedProjId === p.id ? 'bg-accent' : 'hover:bg-accent/40'
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[13px] font-medium text-foreground">{p.name}</span>
                <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                  {p.operationCount}
                </span>
              </div>
              {p.source?.label ? (
                <span className="truncate text-3xs text-muted-foreground">{p.source.label}</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      <div className="flex w-[320px] shrink-0 flex-col border-r border-border bg-background">
        <div className="flex flex-col gap-2 border-b border-border p-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder="搜路径 / 名称 / Tag..."
              className="h-7 pl-8 text-2xs md:text-2xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {['ALL', 'GET', 'POST', 'PUT', 'DELETE'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMethod(m)}
                className={cn(
                  'rounded px-1.5 py-0.5 font-mono text-[10px]',
                  methodFilter === m
                    ? 'bg-accent font-semibold text-foreground'
                    : 'text-muted-foreground hover:bg-accent/40'
                )}
              >
                {m === 'ALL' ? '全部' : m}
              </button>
            ))}
          </div>
          {groups.length > 1 ? (
            <div className="scrollbar-sleek flex max-h-[54px] flex-wrap gap-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => onChangeTag('ALL')}
                className={cn(
                  'rounded border px-1.5 py-0.5 text-[10px] transition-colors',
                  selectedTag === 'ALL'
                    ? 'border-foreground/30 bg-accent text-foreground'
                    : 'border-border/60 text-muted-foreground hover:bg-accent/40 hover:text-foreground'
                )}
              >
                全部分组
              </button>
              {groups.map((g) => (
                <button
                  key={g.name}
                  type="button"
                  onClick={() => onChangeTag(g.name)}
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-[10px] transition-colors',
                    selectedTag === g.name
                      ? 'border-foreground/30 bg-accent text-foreground'
                      : 'border-border/60 text-muted-foreground hover:bg-accent/40 hover:text-foreground'
                  )}
                >
                  {g.name} ({g.count})
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
          {operations.length === 0 ? (
            <DeliveryEmpty title={loading ? '加载接口清单...' : '暂无匹配接口'} />
          ) : (
            operations.map((op) => (
              <button
                key={op.key}
                type="button"
                onClick={() => onSelectOp(op)}
                className={cn(
                  'flex w-full flex-col gap-1 px-3 py-2 text-left transition-colors',
                  selectedOpKey === op.key ? 'bg-accent' : 'hover:bg-accent/40'
                )}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 rounded border border-border px-1 py-px font-mono text-3xs font-semibold text-foreground">
                    {op.method.toUpperCase()}
                  </span>
                  <span
                    className={cn(
                      'truncate font-mono text-2xs text-foreground',
                      op.deprecated && 'line-through opacity-60'
                    )}
                  >
                    {op.path}
                  </span>
                </div>
                <span className="truncate text-3xs text-muted-foreground">
                  {op.summary || op.description || '未命名接口'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  )
}
