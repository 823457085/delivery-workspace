import React, { useCallback, useEffect, useState } from 'react'
import { Bookmark, Eye, Send, Settings } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import { DeliverySectionCard, DeliveryViewHeader } from '../components/DeliveryPrimitives'
import { TeamMarkdown } from './team-chat/TeamMarkdown'
import { WeComConfigModal } from './wecom/WeComConfigModal'
import {
  WeComRecordsPanel,
  type WecomMsgType,
  type WecomPreview,
  type WecomRecord,
  type WecomSaved
} from './wecom/WeComRecordsPanel'

type WecomConfig = { groupName?: string; configured?: boolean; hasWebhook?: boolean }

export function WeComMessagesView(): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState<WecomConfig>({})
  const [history, setHistory] = useState<WecomRecord[]>([])
  const [library, setLibrary] = useState<WecomSaved[]>([])
  const [tab, setTab] = useState<'history' | 'library'>('history')
  const [title, setTitle] = useState('')
  const [msgtype, setMsgtype] = useState<WecomMsgType>('markdown_v2')
  const [content, setContent] = useState('')
  const [preview, setPreview] = useState<WecomPreview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [sending, setSending] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [savingConfig, setSavingConfig] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cfg, hist, lib] = await Promise.all([
        deliveryGet<WecomConfig>('/api/integration-wecom/config').catch(() => ({})),
        deliveryGet<WecomRecord[]>('/api/integration-wecom/messages/history').catch(() => []),
        deliveryGet<WecomSaved[]>('/api/integration-wecom/messages/library').catch(() => [])
      ])
      setConfig(cfg || {})
      setHistory(Array.isArray(hist) ? hist : [])
      setLibrary(Array.isArray(lib) ? lib : [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const byteCount = new TextEncoder().encode(content).byteLength
  const byteLimit = msgtype === 'text' ? 2048 : 4096

  const handlePreview = async (): Promise<void> => {
    if (!title.trim() || !content.trim() || previewing) {
      return
    }
    setPreviewing(true)
    try {
      const res = await deliveryMutate<WecomPreview>('/api/integration-wecom/messages/preview', {
        body: { title: title.trim(), msgtype, content: content.trim() },
        confirmed: true
      })
      setPreview(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '生成发送预览失败')
    } finally {
      setPreviewing(false)
    }
  }

  const handleSend = async (): Promise<void> => {
    if (!preview || !preview.canSend || sending) {
      return
    }
    if (!window.confirm(`确认向企业微信群「${preview.groupName || '已配置群'}」发送该消息？`)) {
      return
    }
    setSending(true)
    try {
      const res = await deliveryMutate<{
        message?: string
        record?: { status?: string; message?: string }
      }>('/api/integration-wecom/messages/send', {
        body: { input: preview.input, previewId: preview.previewId, hash: preview.hash },
        confirmed: true
      })
      const status = res.record?.status
      if (status === 'failed') {
        toast.error(res.message || res.record?.message || '发送企微消息失败')
        await load()
        return
      }
      if (status === 'unknown') {
        toast.warning(res.message || res.record?.message || '发送结果待确认，请核对群内消息')
        setPreview(null)
        await load()
        return
      }
      toast.success(res.message || '已发送企微群消息')
      setPreview(null)
      setTitle('')
      setContent('')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发送企微消息失败')
    } finally {
      setSending(false)
    }
  }

  const handleSaveLibrary = async (kind: 'draft' | 'template'): Promise<void> => {
    if (!title.trim() || !content.trim()) {
      toast.info('请先填写标题与正文')
      return
    }
    try {
      await deliveryMutate('/api/integration-wecom/messages/library', {
        body: { kind, title: title.trim(), msgtype, content: content.trim() },
        confirmed: true
      })
      toast.success(kind === 'draft' ? '已保存为草稿' : '已保存为模板')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存失败')
    }
  }

  const handleDeleteLibrary = async (id: string): Promise<void> => {
    try {
      await deliveryMutate('/api/integration-wecom/messages/library/delete', {
        body: { id },
        confirmed: true
      })
      toast.success('已删除记录')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    }
  }

  const handleReconcile = async (
    id: string,
    outcome: 'delivered' | 'not_delivered'
  ): Promise<void> => {
    try {
      await deliveryMutate('/api/integration-wecom/reconcile', {
        body: { kind: 'message', id, outcome },
        confirmed: true
      })
      toast.success('已更新发送状态')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '核对状态失败')
    }
  }

  const hasWebhook = Boolean(config.configured || config.hasWebhook)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="企微群消息中心"
        subtitle={
          hasWebhook
            ? `目标群：${config.groupName || '已配置 Webhook'} · 支持服务端脱敏预览、草稿模板库与回执核对`
            : '请先点击右上角「机器人设置」配置企业微信群 Webhook'
        }
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => setConfigOpen(true)}
          >
            <Settings className="size-3" />
            机器人设置
          </Button>
        }
      />

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <DeliverySectionCard
            title="编辑并预览群消息"
            meta={`${byteCount} / ${byteLimit} 字节`}
            actions={
              <div className="flex items-center gap-1">
                {(['markdown_v2', 'text'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setMsgtype(t)
                      setPreview(null)
                    }}
                    className={cn(
                      'rounded px-2 py-0.5 text-3xs transition-colors',
                      msgtype === t
                        ? 'bg-accent text-foreground'
                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                    )}
                  >
                    {t === 'markdown_v2' ? 'Markdown' : '纯文本'}
                  </button>
                ))}
              </div>
            }
          >
            <div className="flex flex-col gap-3 p-4">
              <input
                value={title}
                maxLength={160}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setPreview(null)
                }}
                placeholder="消息标题（便于历史检索与归档）*"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
              <Textarea
                value={content}
                onChange={(e) => {
                  setContent(e.target.value)
                  setPreview(null)
                }}
                placeholder="输入 Markdown 或纯文本消息内容，先点击「生成预览」校验再确认发送..."
                className="min-h-[120px] text-xs leading-relaxed md:text-xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => void handleSaveLibrary('draft')}
                  >
                    <Bookmark className="size-3" />
                    存草稿
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-2xs"
                    onClick={() => void handleSaveLibrary('template')}
                  >
                    存模板
                  </Button>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 gap-1.5 text-2xs"
                  disabled={!title.trim() || !content.trim() || previewing || byteCount > byteLimit}
                  onClick={() => void handlePreview()}
                >
                  <Eye className="size-3.5" />
                  {previewing ? '预览中...' : '生成发送预览'}
                </Button>
              </div>
            </div>
          </DeliverySectionCard>

          {preview ? (
            <DeliverySectionCard
              title={`发送前预览 · ${preview.groupName || '默认群'}`}
              meta={`${preview.bytes}/${preview.limit}B`}
              actions={
                <Button
                  type="button"
                  size="sm"
                  className="h-7 gap-1 text-2xs"
                  disabled={!preview.canSend || sending}
                  onClick={() => void handleSend()}
                >
                  <Send className="size-3" />
                  {sending ? '发送中...' : '确认发送到企微群'}
                </Button>
              }
            >
              <div className="p-4">
                {preview.input.msgtype === 'markdown_v2' ? (
                  <TeamMarkdown source={preview.content} />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-xs text-foreground">
                    {preview.content}
                  </pre>
                )}
              </div>
            </DeliverySectionCard>
          ) : null}

          <WeComRecordsPanel
            tab={tab}
            onChangeTab={setTab}
            history={history}
            library={library}
            onLoadToEditor={(input) => {
              setTitle(input.title)
              setMsgtype(input.msgtype)
              setContent(input.content)
              setPreview(null)
            }}
            onReconcile={(id, outcome) => void handleReconcile(id, outcome)}
            onDeleteLibrary={(id) => void handleDeleteLibrary(id)}
          />
        </div>
      </div>

      {configOpen ? (
        <WeComConfigModal
          initialGroupName={config.groupName || ''}
          hasWebhook={hasWebhook}
          saving={savingConfig}
          onClose={() => setConfigOpen(false)}
          onSave={async (payload) => {
            setSavingConfig(true)
            try {
              await deliveryMutate('/api/integration-wecom/config', {
                body: payload,
                confirmed: true
              })
              setConfigOpen(false)
              toast.success('企微机器人配置已保存')
              await load()
            } catch (error) {
              toast.error(error instanceof Error ? error.message : '保存配置失败')
            } finally {
              setSavingConfig(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}
