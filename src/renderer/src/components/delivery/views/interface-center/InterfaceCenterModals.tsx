import React, { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function CreateInterfaceProjectModal({
  saving,
  onClose,
  onSubmit
}: {
  saving: boolean
  onClose: () => void
  onSubmit: (payload: { name: string; description: string }) => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[460px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">新建本地接口项目</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 p-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">项目名称 *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如 商家中心 BFF"
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">项目描述</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="可选描述"
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || !name.trim()}
            onClick={() => onSubmit({ name: name.trim(), description: description.trim() })}
          >
            {saving ? '创建中...' : '创建项目'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function ApifoxConnectModal({
  connected,
  saving,
  onClose,
  onConnect,
  onDisconnect
}: {
  connected: boolean
  saving: boolean
  onClose: () => void
  onConnect: (token: string) => void
  onDisconnect: () => void
}): React.JSX.Element {
  const [token, setToken] = useState('')
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[480px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Apifox 访问令牌配置</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 p-4">
          <p className="text-2xs text-muted-foreground">
            当前状态：{connected ? '已连接 Apifox' : '未连接'}。连接后可直接同步 Apifox 项目与
            OpenAPI 契约。
          </p>
          <input
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="输入 Apifox OpenAPI Access Token"
            className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </div>
        <div className="flex items-center justify-between border-t border-border bg-muted/20 px-4 py-3">
          {connected ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive"
              disabled={saving}
              onClick={onDisconnect}
            >
              断开连接
            </Button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || !token.trim()}
              onClick={() => onConnect(token.trim())}
            >
              {saving ? '保存中...' : '保存并连接'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
