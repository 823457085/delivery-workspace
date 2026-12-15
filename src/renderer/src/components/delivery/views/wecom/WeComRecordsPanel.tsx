import React from 'react'
import { MessageSquare, RotateCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'

export type WecomMsgType = 'text' | 'markdown_v2'
export type WecomInput = { title: string; msgtype: WecomMsgType; content: string }
export type WecomPreview = {
  input: WecomInput
  previewId: string
  groupName: string
  content: string
  bytes: number
  limit: number
  canSend: boolean
  hash: string
}
export type WecomRecord = {
  id: string
  preview: WecomPreview
  status: 'sending' | 'sent' | 'failed' | 'unknown'
  attemptedAt: string
  finishedAt: string
  message: string
}
export type WecomSaved = WecomInput & { id: string; kind: 'draft' | 'template'; updatedAt: string }

export function WeComRecordsPanel({
  tab,
  onChangeTab,
  history,
  library,
  onLoadToEditor,
  onReconcile,
  onDeleteLibrary
}: {
  tab: 'history' | 'library'
  onChangeTab: (next: 'history' | 'library') => void
  history: WecomRecord[]
  library: WecomSaved[]
  onLoadToEditor: (input: WecomInput) => void
  onReconcile: (id: string, outcome: 'delivered' | 'not_delivered') => void
  onDeleteLibrary: (id: string) => void
}): React.JSX.Element {
  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChangeTab('history')}
          className={cn(
            'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
            tab === 'history'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
          )}
        >
          发送回执历史 ({history.length})
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('library')}
          className={cn(
            'rounded-md px-2.5 py-1 text-2xs font-medium transition-colors',
            tab === 'library'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
          )}
        >
          草稿与模板库 ({library.length})
        </button>
      </div>

      {tab === 'history' ? (
        <DeliverySectionCard title="企微消息发送记录" meta={`${history.length}`}>
          {history.length === 0 ? (
            <DeliveryEmpty title="暂无发送记录" />
          ) : (
            <div className="divide-y divide-border/70">
              {history.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <MessageSquare className="size-3.5 text-muted-foreground" />
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {item.preview?.input?.title || '未命名消息'}
                      </span>
                      <span className="font-mono text-3xs text-muted-foreground">
                        {item.preview?.groupName || ''}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-2xs text-muted-foreground">
                      {item.preview?.content || item.message}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <DeliveryStatusPill
                      label={item.status}
                      tone={
                        item.status === 'sent'
                          ? 'success'
                          : item.status === 'failed'
                            ? 'danger'
                            : item.status === 'unknown'
                              ? 'warning'
                              : 'active'
                      }
                    />
                    {item.status === 'failed' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 gap-1 px-2 text-3xs"
                        onClick={() => onLoadToEditor(item.preview.input)}
                      >
                        <RotateCw className="size-3" />
                        重编
                      </Button>
                    ) : null}
                    {item.status === 'unknown' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-3xs"
                        onClick={() => onReconcile(item.id, 'delivered')}
                      >
                        标为已达
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DeliverySectionCard>
      ) : (
        <DeliverySectionCard title="草稿与模板" meta={`${library.length}`}>
          {library.length === 0 ? (
            <DeliveryEmpty title="暂无保存的草稿或模板" />
          ) : (
            <div className="divide-y divide-border/70">
              {library.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <DeliveryStatusPill label={item.kind === 'template' ? '模板' : '草稿'} />
                      <span className="truncate text-xs font-medium text-foreground">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-3xs text-muted-foreground">{item.content}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-3xs"
                      onClick={() =>
                        onLoadToEditor({
                          title: item.title,
                          msgtype: item.msgtype,
                          content: item.content
                        })
                      }
                    >
                      载入编辑
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="删除记录"
                      onClick={() => onDeleteLibrary(item.id)}
                    >
                      <Trash2 className="size-3 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DeliverySectionCard>
      )}
    </>
  )
}
