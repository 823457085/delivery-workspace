import React, { useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deliveryMutate } from '../../lib/delivery-client'

export type IntegrationPluginItem = {
  id: string
  name: string
  enabled: boolean
  installed?: boolean
  configured: boolean
  local?: boolean
  restartRequired?: boolean
  connection?: { type?: string; label?: string }
  baseUrl?: string
  username?: string
  groupName?: string
}

export function IntegrationConfigModal({
  plugin,
  onClose,
  onSaved
}: {
  plugin: IntegrationPluginItem
  onClose: () => void
  onSaved: () => Promise<void>
}): React.JSX.Element {
  const isWecom = plugin.id === 'wecom'
  const isLinkOnly = ['link', 'catalog'].includes(plugin.connection?.type || '')

  const [baseUrl, setBaseUrl] = useState(plugin.baseUrl || '')
  const [username, setUsername] = useState(plugin.username || '')
  const [token, setToken] = useState('')
  const [groupName, setGroupName] = useState(plugin.groupName || '')
  const [webhook, setWebhook] = useState('')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)

  const buildPayload = (): Record<string, unknown> => {
    if (isWecom) {
      return {
        enabled: plugin.enabled,
        groupName: groupName.trim(),
        ...(webhook.trim() ? { webhook: webhook.trim() } : {})
      }
    }
    if (isLinkOnly) {
      return { enabled: plugin.enabled, baseUrl: baseUrl.trim() }
    }
    return {
      enabled: plugin.enabled,
      baseUrl: baseUrl.trim(),
      username: username.trim(),
      ...(token.trim() ? { token: token.trim() } : {})
    }
  }

  const handleTest = async (): Promise<void> => {
    setTesting(true)
    try {
      const res = await deliveryMutate<{ message?: string }>(
        `/api/plugins/${encodeURIComponent(plugin.id)}/test`,
        { body: buildPayload(), confirmed: true }
      )
      toast.success(res.message || `${plugin.name} 连通性正常`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `${plugin.name} 连通检测失败`)
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      await deliveryMutate(`/api/plugins/${encodeURIComponent(plugin.id)}/configure`, {
        body: buildPayload(),
        confirmed: true
      })
      toast.success(`${plugin.name} 连接配置已保存`)
      await onSaved()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存插件配置失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[500px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">配置连接 · {plugin.name}</h3>
          <button
            type="button"
            disabled={saving || testing}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {isWecom ? (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-foreground">群名称</label>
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
                    plugin.configured ? '已配置，留空保留原值' : 'https://qyapi.weixin.qq.com/...'
                  }
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-foreground">
                  服务地址 (Base URL)
                </label>
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
              {!isLinkOnly ? (
                <>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-foreground">
                      用户名 / 邮箱
                    </label>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-foreground">
                      API Token / 密码
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder={plugin.configured ? '已保存，留空保留原值' : '输入 API Token'}
                      className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                    />
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/20 px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1 text-2xs"
            disabled={testing || saving}
            onClick={() => void handleTest()}
          >
            <ShieldCheck className="size-3.5" />
            {testing ? '检测中...' : '测试连通性'}
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || testing}
              onClick={onClose}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || testing}
              onClick={() => void handleSave()}
            >
              {saving ? '保存中...' : '保存配置'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
