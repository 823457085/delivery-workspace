import React, { useCallback, useState } from 'react'
import { Copy, ExternalLink, Search, Sparkles } from 'lucide-react'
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

type ConfluencePage = {
  id: string
  title: string
  spaceKey?: string
  url?: string
  excerpt?: string
}

export function KnowledgeView(): React.JSX.Element {
  const [cfQuery, setCfQuery] = useState('')
  const [cfField, setCfField] = useState<'title' | 'text'>('title')
  const [cfLoading, setCfLoading] = useState(false)
  const [cfPages, setCfPages] = useState<ConfluencePage[]>([])
  const [selectedCf, setSelectedCf] = useState<ConfluencePage | null>(null)
  const [cfContent, setCfContent] = useState('')

  const searchConfluence = useCallback(async (q: string, field: 'title' | 'text') => {
    setCfLoading(true)
    try {
      const params = new URLSearchParams({ workspacePath: '', q, start: '0', field })
      const res = await deliveryGet<{ pages?: ConfluencePage[] }>(
        `/api/agent-runtimes/confluence/search?${params.toString()}`
      )
      setCfPages(res.pages ?? [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Confluence 搜索失败')
    } finally {
      setCfLoading(false)
    }
  }, [])

  const openConfluencePage = async (page: ConfluencePage): Promise<void> => {
    setSelectedCf(page)
    setCfContent('')
    try {
      const res = await deliveryGet<{ text?: string; content?: string }>(
        `/api/agent-runtimes/confluence/page?id=${encodeURIComponent(page.id)}`
      )
      setCfContent(res.text || res.content || '')
    } catch {
      setCfContent(page.excerpt || '无法读取正文，可直接点击右上角在浏览器查看原文。')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="Confluence 知识检索"
        subtitle="全文检索与原文预览，一键生成 @文档引用 或直接带入 Agent 对话上下文"
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[340px] shrink-0 flex-col border-r border-border bg-background">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void searchConfluence(cfQuery, cfField)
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
                  className="h-7 pl-8 text-2xs"
                />
              </div>
              <Button type="submit" size="sm" className="h-7 px-2.5 text-2xs" disabled={cfLoading}>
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
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
            {cfLoading ? (
              <DeliveryEmpty loading title="正在检索 Confluence..." />
            ) : cfPages.length === 0 ? (
              <DeliveryEmpty title="输入关键词检索 Confluence 页面" />
            ) : (
              cfPages.map((page) => (
                <button
                  key={page.id}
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
                    #{page.id} {page.spaceKey ? `· ${page.spaceKey}` : ''}
                  </span>
                </button>
              ))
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
                  <h2 className="text-[15px] font-semibold text-foreground">{selectedCf.title}</h2>
                  <p className="mt-0.5 font-mono text-3xs text-muted-foreground">
                    Page ID: {selectedCf.id}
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
                        prompt: `参考 Confluence 文档《${selectedCf.title}》（${selectedCf.url || selectedCf.id}）：\n\n${cfContent.slice(0, 6000)}`
                      })
                    }
                  >
                    <Sparkles className="size-3.5" />
                    带入 Agent 对话
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() =>
                      void copyToClipboard(`@文档:${selectedCf.title}`, '已复制 @文档 引用')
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
              <DeliverySectionCard title="文档正文预览">
                <pre className="whitespace-pre-wrap p-4 font-sans text-2xs leading-relaxed text-foreground">
                  {cfContent || '加载中...'}
                </pre>
              </DeliverySectionCard>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
