import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Copy, ExternalLink, FileCode2, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { deliveryGet, openDeliveryExternalUrl } from '../lib/delivery-client'
import { copyToClipboard, launchOrcaAgentTask } from '../lib/orca-bridge'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import {
  LocalWorkspaceKnowledgePane,
  type LocalKnowledgeProject
} from './knowledge/LocalWorkspaceKnowledgePane'
import { TeamMarkdown } from './team-chat/TeamMarkdown'

type ConfluencePage = {
  id: string
  reference: string
  title: string
  spaceKey?: string
  url?: string
  excerpt?: string
  version?: number
  updatedAt?: string
}

export function KnowledgeView(): React.JSX.Element {
  const [mode, setMode] = useState<'confluence' | 'workspace'>('confluence')
  const [cfQuery, setCfQuery] = useState('')
  const [cfField, setCfField] = useState<'title' | 'text'>('title')
  const [cfLoading, setCfLoading] = useState(false)
  const [cfPages, setCfPages] = useState<ConfluencePage[]>([])
  const [cfHasMore, setCfHasMore] = useState(false)
  const [cfStart, setCfStart] = useState(0)
  const [selectedCf, setSelectedCf] = useState<ConfluencePage | null>(null)
  const [cfContent, setCfContent] = useState('')
  const [cfContentLoading, setCfContentLoading] = useState(false)
  const [cfTruncated, setCfTruncated] = useState(false)
  const [projects, setProjects] = useState<LocalKnowledgeProject[]>([])
  const [workspacePath, setWorkspacePath] = useState('')
  const workspacePathRef = useRef('')
  workspacePathRef.current = workspacePath

  const searchConfluence = useCallback(
    async (q: string, field: 'title' | 'text', start = 0, append = false) => {
      setCfLoading(true)
      try {
        const params = new URLSearchParams({
          workspacePath: workspacePathRef.current || '',
          q,
          start: String(start),
          field
        })
        const res = await deliveryGet<{ pages?: ConfluencePage[]; hasMore?: boolean }>(
          `/api/agent-runtimes/confluence/search?${params.toString()}`
        )
        const next = res.pages ?? []
        setCfPages((prev) => (append ? [...prev, ...next] : next))
        setCfHasMore(Boolean(res.hasMore))
        setCfStart(start)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Confluence 搜索失败')
      } finally {
        setCfLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void searchConfluence('', 'title', 0, false)
  }, [searchConfluence])

  useEffect(() => {
    void deliveryGet<{ projects?: LocalKnowledgeProject[] }>('/api/source/projects')
      .then((res) => {
        const list = res.projects ?? []
        setProjects(list)
        setWorkspacePath((prev) => prev || list[0]?.path || '')
      })
      .catch(() => {})
  }, [])

  const openConfluencePage = async (page: ConfluencePage): Promise<void> => {
    setSelectedCf(page)
    setCfContent('')
    setCfTruncated(false)
    setCfContentLoading(true)
    try {
      const ref = page.reference || `confluence:${page.id}`
      const res = await deliveryGet<{
        content?: string
        version?: number
        updatedAt?: string
        truncated?: boolean
      }>(`/api/agent-runtimes/confluence/page?reference=${encodeURIComponent(ref)}`)
      setCfContent(res.content || page.excerpt || '')
      setCfTruncated(Boolean(res.truncated))
      if (res.version || res.updatedAt) {
        setSelectedCf((prev) =>
          prev?.id === page.id
            ? {
                ...prev,
                version: res.version ?? prev.version,
                updatedAt: res.updatedAt ?? prev.updatedAt
              }
            : prev
        )
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取文档正文失败')
      setCfContent(page.excerpt || '无法读取正文，可直接点击右上角在浏览器查看原文。')
    } finally {
      setCfContentLoading(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="知识检索 · Confluence & 本地仓库"
        subtitle="支持 Confluence 正文预览与合法 @confluence 引用，以及本地项目文件/全文/Skills 检索"
        actions={
          <div className="flex items-center gap-1 rounded-md border border-border bg-muted/30 p-0.5">
            <button
              type="button"
              onClick={() => setMode('confluence')}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2 py-0.5 text-2xs font-medium transition-colors',
                mode === 'confluence'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <BookOpen className="size-3" />
              Confluence
            </button>
            <button
              type="button"
              onClick={() => setMode('workspace')}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2 py-0.5 text-2xs font-medium transition-colors',
                mode === 'workspace'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <FileCode2 className="size-3" />
              本地仓库知识
            </button>
          </div>
        }
      />

      {mode === 'confluence' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex w-[340px] shrink-0 flex-col border-r border-border bg-background">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void searchConfluence(cfQuery, cfField, 0, false)
              }}
              className="flex flex-col gap-2 border-b border-border p-3"
            >
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={cfQuery}
                    onChange={(e) => setCfQuery(e.target.value)}
                    placeholder="搜索 Confluence 关键词..."
                    className="h-7 pl-8 text-2xs md:text-2xs"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="h-7 px-2.5 text-2xs"
                  disabled={cfLoading}
                >
                  搜索
                </Button>
              </div>
              <div className="flex items-center gap-1 text-3xs">
                {(['title', 'text'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCfField(f)}
                    className={cn(
                      'rounded px-2 py-0.5',
                      cfField === f
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent/50'
                    )}
                  >
                    {f === 'title' ? '按标题' : '按正文'}
                  </button>
                ))}
              </div>
            </form>
            <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
              {cfLoading && cfPages.length === 0 ? (
                <DeliveryEmpty loading title="正在检索 Confluence..." />
              ) : cfPages.length === 0 ? (
                <DeliveryEmpty title="暂无匹配的 Confluence 文档" />
              ) : (
                <>
                  {cfPages.map((page) => (
                    <button
                      key={page.reference || page.id}
                      type="button"
                      onClick={() => void openConfluencePage(page)}
                      className={cn(
                        'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors',
                        selectedCf?.id === page.id ? 'bg-accent' : 'hover:bg-accent/40'
                      )}
                    >
                      <span className="line-clamp-2 text-[13px] font-medium text-foreground">
                        {page.title}
                      </span>
                      <span className="font-mono text-3xs text-muted-foreground">
                        #{page.id}
                        {page.spaceKey ? ` · ${page.spaceKey}` : ''}
                        {page.version ? ` · v${page.version}` : ''}
                      </span>
                    </button>
                  ))}
                  {cfHasMore ? (
                    <div className="p-2.5 text-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-2xs"
                        disabled={cfLoading}
                        onClick={() => void searchConfluence(cfQuery, cfField, cfStart + 12, true)}
                      >
                        {cfLoading ? '加载中...' : '加载更多'}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="scrollbar-sleek min-w-0 flex-1 overflow-y-auto p-5">
            {!selectedCf ? (
              <DeliveryEmpty title="选择一篇 Confluence 文档预览原文" />
            ) : (
              <div className="mx-auto flex max-w-4xl flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] font-semibold text-foreground">
                      {selectedCf.title}
                    </h2>
                    <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                      Page #{selectedCf.id}
                      {selectedCf.spaceKey ? ` · ${selectedCf.spaceKey}` : ''}
                      {selectedCf.version ? ` · v${selectedCf.version}` : ''}
                      {selectedCf.updatedAt
                        ? ` · 更新于 ${new Date(selectedCf.updatedAt).toLocaleString('zh-CN')}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      onClick={() =>
                        void launchOrcaAgentTask({
                          name: `doc-${selectedCf.id}`,
                          prompt: `参考 Confluence 文档《${selectedCf.title}》（@${selectedCf.reference}）：\n\n${cfContent.slice(0, 6000)}`
                        })
                      }
                    >
                      <Sparkles className="size-3.5" />
                      带入 Agent
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 gap-1 text-2xs"
                      onClick={() =>
                        void copyToClipboard(
                          selectedCf.reference ? `@${selectedCf.reference}` : selectedCf.title,
                          '已复制 @confluence 引用'
                        )
                      }
                    >
                      <Copy className="size-3.5" />
                      复制 @引用
                    </Button>
                    {selectedCf.url ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 text-2xs"
                        onClick={() => void openDeliveryExternalUrl(selectedCf.url!)}
                      >
                        <ExternalLink className="size-3.5" />
                        原文
                      </Button>
                    ) : null}
                  </div>
                </div>
                <DeliverySectionCard
                  title="文档正文预览"
                  meta={cfTruncated ? '已截断显示' : undefined}
                >
                  <div className="p-4">
                    {cfContentLoading ? (
                      <p className="text-2xs text-muted-foreground">正在加载文档正文...</p>
                    ) : (
                      <TeamMarkdown source={cfContent || '暂无正文内容'} />
                    )}
                  </div>
                </DeliverySectionCard>
              </div>
            )}
          </div>
        </div>
      ) : (
        <LocalWorkspaceKnowledgePane
          projects={projects}
          workspacePath={workspacePath}
          onChangeWorkspace={setWorkspacePath}
        />
      )}
    </div>
  )
}
