import React, { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'

export type LocalProjectOption = {
  path: string
  displayName?: string
  folderName: string
  branch?: string
}

const COMMAND_PRESETS = [
  { label: 'pnpm dev', value: 'pnpm dev' },
  { label: 'npm run dev', value: 'npm run dev' },
  { label: 'pnpm preview', value: 'pnpm preview' },
  { label: 'yarn dev', value: 'yarn dev' }
] as const

export function CreatePortServiceModal({
  projects,
  busy,
  onClose,
  onSubmit
}: {
  projects: LocalProjectOption[]
  busy: boolean
  onClose: () => void
  onSubmit: (payload: {
    action: 'create'
    cwd: string
    command: string
    port?: number
    usePm2: boolean
    pm2Name?: string
  }) => void
}): React.JSX.Element {
  const [cwd, setCwd] = useState(projects[0]?.path ?? '')
  const [command, setCommand] = useState('pnpm dev')
  const [portText, setPortText] = useState('')
  const [usePm2, setUsePm2] = useState(true)
  const [pm2Name, setPm2Name] = useState('')

  const parsedPort = portText.trim() ? Number(portText.trim()) : undefined
  const validPort =
    parsedPort === undefined ||
    (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65_535)
  const canSubmit = !busy && Boolean(cwd.trim()) && Boolean(command.trim()) && validPort

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">拉起新的开发服务</h3>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="scrollbar-sleek max-h-[75vh] space-y-3 overflow-y-auto p-4">
          {projects.length > 0 ? (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">快速选择本地项目</label>
              <T3Select
                value={projects.some((p) => p.path === cwd) ? cwd : ''}
                onValueChange={setCwd}
                variant="default"
                searchable
                placeholder="选择已发现的本地 Git 仓库..."
                className="w-full"
                options={projects.map((p) => ({
                  value: p.path,
                  label:
                    p.displayName && p.displayName !== p.folderName
                      ? `${p.displayName} · ${p.folderName}`
                      : p.displayName || p.folderName,
                  description: p.path,
                  badge: p.branch
                }))}
              />
            </div>
          ) : null}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">工作目录 (cwd)</label>
            <input
              value={cwd}
              onChange={(e) => setCwd(e.target.value)}
              placeholder="/Users/.../my-project"
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">启动命令</label>
              <div className="flex items-center gap-1">
                {COMMAND_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setCommand(preset.value)}
                    className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="例如 pnpm dev --port 5173"
              className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">目标端口（可选）</label>
              <input
                value={portText}
                onChange={(e) => setPortText(e.target.value)}
                placeholder="例如 5173"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-foreground">PM2 名称（可选）</label>
              <input
                value={pm2Name}
                disabled={!usePm2}
                onChange={(e) => setPm2Name(e.target.value)}
                placeholder="留空自动生成"
                className="h-8 w-full rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45 dark:bg-input/30"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={usePm2}
              onChange={(e) => setUsePm2(e.target.checked)}
              className="size-3.5 accent-foreground"
            />
            使用 PM2 托管进程（推荐，便于后续重启与状态追踪）
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmit}
            onClick={() =>
              onSubmit({
                action: 'create',
                cwd: cwd.trim(),
                command: command.trim(),
                ...(parsedPort ? { port: parsedPort } : {}),
                usePm2,
                ...(usePm2 && pm2Name.trim() ? { pm2Name: pm2Name.trim() } : {})
              })
            }
          >
            {busy ? '启动中...' : '立即拉起'}
          </Button>
        </div>
      </div>
    </div>
  )
}
