import React, { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function WeComConfigModal({
  initialGroupName,
  hasWebhook,
  saving,
  onClose,
  onSave
}: {
  initialGroupName: string
  hasWebhook: boolean
  saving: boolean
  onClose: () => void
  onSave: (payload: { groupName: string; webhook?: string }) => void
}): React.JSX.Element {
  const [groupName, setGroupName] = useState(initialGroupName)
  const [webhook, setWebhook] = useState('')

  const canSave = !saving && Boolean(groupName.trim()) && (hasWebhook || Boolean(webhook.trim()))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[500px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">企业微信机器人配置</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 p-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">目标群名称 *</label>
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="例如 研发交付群"
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">Webhook 地址</label>
            <input
              type="password"
              autoComplete="new-password"
              value={webhook}
              onChange={(e) => setWebhook(e.target.value)}
              placeholder={
                hasWebhook
                  ? '已保存 Webhook，留空保留原值'
                  : 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...'
              }
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
            <p className="text-3xs text-muted-foreground">
              Webhook 密钥仅保存在本机，不会在页面明文回显。
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canSave}
            onClick={() =>
              onSave({
                groupName: groupName.trim(),
                ...(webhook.trim() ? { webhook: webhook.trim() } : {})
              })
            }
          >
            {saving ? '保存中...' : '保存配置'}
          </Button>
        </div>
      </div>
    </div>
  )
}
