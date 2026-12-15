import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { deliveryGet } from '../../lib/delivery-client'
import { copyToClipboard } from '../../lib/orca-bridge'
import { DeliveryEmpty } from '../../components/DeliveryPrimitives'

export type LocalKnowledgeProject = { path: string; displayName?: string; folderName: string }
type LocalKnowledgeRes = {
  files?: string[]
  matches?: { path: string; line: number; text: string }[]
  skills?: { name: string; description?: string; source?: string; path?: string }[]
}

export function LocalWorkspaceKnowledgePane({
  projects,
  workspacePath,
  onChangeWorkspace
}: {
  projects: LocalKnowledgeProject[]
  workspacePath: string
  onChangeWorkspace: (path: string) => void
}): React.JSX.Element {
  const [wsQuery, setWsQuery] = useState('')
  const [wsLoading, setWsLoading] = useState(false)
  const [wsData, setWsData] = useState<LocalKnowledgeRes>({})
  const [wsTab, setWsTab] = useState<'files' | 'matches' | 'skills'>('files')

  useEffect(() => {
    if (!workspacePath) {
      setWsData({})
      setWsLoading(false)
      return
    }
    let cancelled = false
    const delay = wsQuery.trim() ? 250 : 0
    const timer = window.setTimeout(() => {
      setWsLoading(true)
      const params = new URLSearchParams({ workspacePath, provider: 'codex', q: wsQuery })
      void deliveryGet<LocalKnowledgeRes>(`/api/agent-runtimes/knowledge?${params.toString()}`)
        .then((res) => {
          if (!cancelled) {
            setWsData(res)
          }
        })
        .catch((error) => {
          if (!cancelled) {
            toast.error(error instanceof Error ? error.message : '检索本地工作区知识失败')
          }
        })
        .finally(() => {
          if (!cancelled) {
            setWsLoading(false)
          }
        })
    }, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [workspacePath, wsQuery])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-2.5">
        <T3Select
          value={workspacePath}
          onValueChange={onChangeWorkspace}
          searchable
          placeholder="选择本地项目仓库..."
          className="w-[260px] max-w-full"
          options={projects.map((p) => ({
            value: p.path,
            label:
              p.displayName && p.displayName !== p.folderName
                ? `${p.displayName} · ${p.folderName}`
                : p.displayName || p.folderName,
            description: p.path
          }))}
        />
        <div className="flex h-7 w-[240px] items-center gap-1.5 rounded-md border border-input bg-transparent px-2 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[2px] focus-within:ring-ring/40 dark:bg-input/30">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            value={wsQuery}
            onChange={(e) => setWsQuery(e.target.value)}
            placeholder="检索文件名 / 正文（≥2字） / Skill..."
            className="min-w-0 flex-1 bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground/60"
          />
        </div>
        <div className="ml-auto flex items-center gap-1">
          {(
            [
              ['files', `文件 (${wsData.files?.length ?? 0})`],
              ['matches', `全文匹配 (${wsData.matches?.length ?? 0})`],
              ['skills', `Skills (${wsData.skills?.length ?? 0})`]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setWsTab(id)}
              className={cn(
                'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
                wsTab === id
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        {wsLoading ? (
          <DeliveryEmpty loading title="正在检索本地工作区..." />
        ) : wsTab === 'files' ? (
          <div className="divide-y divide-border/60 rounded-lg border border-border bg-card">
            {(wsData.files ?? []).length === 0 ? (
              <DeliveryEmpty title="暂无匹配文件" />
            ) : (
              (wsData.files ?? []).slice(0, 100).map((f) => (
                <div
                  key={f}
                  className="flex items-center justify-between gap-2 px-3.5 py-2 font-mono text-2xs"
                >
                  <span className="min-w-0 truncate text-foreground">{f}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 shrink-0 text-3xs"
                    onClick={() => void copyToClipboard(`@${f}`, '已复制文件引用')}
                  >
                    复制 @路径
                  </Button>
                </div>
              ))
            )}
          </div>
        ) : wsTab === 'matches' ? (
          <div className="divide-y divide-border/60 rounded-lg border border-border bg-card">
            {(wsData.matches ?? []).length === 0 ? (
              <DeliveryEmpty title="输入 2 个以上关键词执行全文检索" />
            ) : (
              (wsData.matches ?? []).slice(0, 80).map((m, idx) => (
                <div key={`${m.path}:${m.line}:${idx}`} className="px-3.5 py-2.5">
                  <div className="font-mono text-3xs text-muted-foreground">
                    {m.path}:{m.line}
                  </div>
                  <pre className="mt-1 overflow-x-auto font-mono text-2xs text-foreground">
                    {m.text}
                  </pre>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="divide-y divide-border/60 rounded-lg border border-border bg-card">
            {(wsData.skills ?? []).length === 0 ? (
              <DeliveryEmpty title="未发现可用 Skill" />
            ) : (
              (wsData.skills ?? []).map((skill) => (
                <div key={skill.name} className="px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                    <span>{skill.name}</span>
                    {skill.source ? (
                      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {skill.source}
                      </span>
                    ) : null}
                  </div>
                  {skill.description ? (
                    <p className="mt-0.5 text-2xs text-muted-foreground">{skill.description}</p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
