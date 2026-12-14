import React, { useCallback, useEffect, useState } from 'react'
import { MessageSquare, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

export function WeComMessagesView(): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [history, setHistory] = useState<
    { id?: string; title?: string; content?: string; status?: string; createdAt?: string }[]
  >([])
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{
        history?: {
          id?: string
          title?: string
          content?: string
          status?: string
          createdAt?: string
        }[]
      }>('/api/workspace-reports')
      setHistory((res.history ?? []).slice(0, 20))
    } catch {
      setHistory([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleSend = async (): Promise<void> => {
    if (!content.trim() || sending) {
      return
    }
    if (!window.confirm('确认向企业微信群发送该消息？')) {
      return
    }
    setSending(true)
    try {
      await deliveryMutate('/api/wecom/send', {
        body: { content: content.trim() },
        confirmed: true
      })
      setContent('')
      toast.success('已发送企微群消息')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发送企微消息失败')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="企微群消息与通知汇报"
        subtitle="通过已配置的企微 Webhook 手动发送群消息，并查看近期汇报发送记录"
        onRefresh={() => void load()}
        refreshing={loading}
      />
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <DeliverySectionCard title="手动发送群消息">
            <div className="flex flex-col gap-3 p-4">
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="输入 Markdown 或纯文本群消息内容（发送前会再次弹出确认）..."
                className="min-h-[120px] text-[13px]"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5"
                  disabled={!content.trim() || sending}
                  onClick={() => void handleSend()}
                >
                  <Send className="size-3.5" />
                  {sending ? '发送中...' : '发送企微群消息'}
                </Button>
              </div>
            </div>
          </DeliverySectionCard>

          <DeliverySectionCard title="最近推送与汇报历史" meta={`${history.length}`}>
            {history.length === 0 ? (
              <DeliveryEmpty title="暂无推送历史" />
            ) : (
              <div className="divide-y divide-border/70">
                {history.map((item, idx) => (
                  <div
                    key={item.id || String(idx)}
                    className="flex items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="size-3.5 text-muted-foreground" />
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {item.title || '汇报消息'}
                        </span>
                      </div>
                      {item.content ? (
                        <p className="mt-1 line-clamp-2 text-2xs text-muted-foreground">
                          {item.content}
                        </p>
                      ) : null}
                    </div>
                    <DeliveryStatusPill label={item.status || 'sent'} tone="success" />
                  </div>
                ))}
              </div>
            )}
          </DeliverySectionCard>
        </div>
      </div>
    </div>
  )
}
