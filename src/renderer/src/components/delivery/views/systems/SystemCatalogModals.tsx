import React, { useState } from 'react'
import { Copy, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'

export type SystemAccountItem = {
  id?: string
  username: string
  password: string
}

export function SystemAccountsModal({
  title,
  accounts,
  saving,
  onClose,
  onSave
}: {
  title: string
  accounts: SystemAccountItem[]
  saving: boolean
  onClose: () => void
  onSave: (next: SystemAccountItem[]) => void
}): React.JSX.Element {
  const [rows, setRows] = useState<SystemAccountItem[]>(
    accounts.length > 0 ? accounts : [{ username: '', password: '' }]
  )

  const copyField = async (value: string, label: string): Promise<void> => {
    if (!value) {
      return
    }
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`已复制${label}`)
    } catch {
      toast.error('剪贴板写入失败')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[82vh] w-full max-w-[580px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">环境测试账号 · {title}</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
          {rows.map((row, idx) => (
            <div
              key={row.id || `acc-${idx}`}
              className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 rounded-lg border border-border/70 bg-muted/20 p-2.5"
            >
              <div className="flex items-center gap-1">
                <input
                  value={row.username}
                  placeholder="账号 / 用户名"
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, username: e.target.value } : item
                      )
                    )
                  }
                  className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  title="复制账号"
                  onClick={() => void copyField(row.username, '账号')}
                >
                  <Copy className="size-3" />
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <input
                  value={row.password}
                  placeholder="密码"
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, password: e.target.value } : item
                      )
                    )
                  }
                  className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  title="复制密码"
                  onClick={() => void copyField(row.password, '密码')}
                >
                  <Copy className="size-3" />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                title="删除此账号"
                onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
              >
                <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-2xs"
            onClick={() => setRows((prev) => [...prev, { username: '', password: '' }])}
          >
            <Plus className="size-3" />
            新增账号
          </Button>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onClose}>
            关闭
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => onSave(rows.filter((r) => r.username.trim() || r.password.trim()))}
          >
            {saving ? '保存中...' : '保存账号'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function AddSystemProjectModal({
  saving,
  onClose,
  onSubmit
}: {
  saving: boolean
  onClose: () => void
  onSubmit: (row: {
    name: string
    region: string
    environment: string
    branch: string
    url: string
    repository: string
    notes: string
  }) => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [region, setRegion] = useState('国内')
  const [environment, setEnvironment] = useState('test')
  const [branch, setBranch] = useState('')
  const [url, setUrl] = useState('')
  const [repository, setRepository] = useState('')
  const [notes, setNotes] = useState('')

  const canSave = !saving && Boolean(name.trim()) && Boolean(environment.trim())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">新增系统 / 环境入口</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="scrollbar-sleek max-h-[75vh] space-y-3 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">系统名称 *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如 商家管理后台"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">区域分类</label>
              <T3Select
                value={region}
                onValueChange={setRegion}
                variant="default"
                className="w-full"
                options={[
                  { value: '海外', label: '海外' },
                  { value: '国内', label: '国内' },
                  { value: '其他', label: '其他' }
                ]}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">环境名称 *</label>
              <input
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
                placeholder="dev / test / pre / prod"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">对应分支</label>
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="例如 test / main"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">访问地址 (URL)</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">代码仓库地址</label>
            <input
              value={repository}
              onChange={(e) => setRepository(e.target.value)}
              placeholder="https://codeup.aliyun.com/..."
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">备注</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="可选说明"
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
            disabled={!canSave}
            onClick={() =>
              onSubmit({
                name: name.trim(),
                region,
                environment: environment.trim(),
                branch: branch.trim(),
                url: url.trim(),
                repository: repository.trim(),
                notes: notes.trim()
              })
            }
          >
            {saving ? '保存中...' : '保存系统'}
          </Button>
        </div>
      </div>
    </div>
  )
}
