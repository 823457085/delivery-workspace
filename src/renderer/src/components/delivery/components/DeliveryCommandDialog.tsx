import React, { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Layers, Search, Sparkles } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { cn } from '@/lib/class-names'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { DELIVERY_MODULES, DELIVERY_MODULE_GROUPS } from '../lib/delivery-modules'
import { openOrcaNativeSkills, returnToOrcaWorkspaces } from '../lib/orca-bridge'
import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

export function DeliveryCommandDialog({
  open,
  onOpenChange,
  activeModule,
  onSelectModule
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModule: DeliveryModuleId
  onSelectModule: (id: DeliveryModuleId) => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  useEffect(() => {
    if (!open) {
      setQuery('')
      setSelectedIndex(0)
    }
  }, [open])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const moduleEntries = DELIVERY_MODULES.filter((mod) => {
      if (!q) {
        return true
      }
      return (
        mod.label.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q) ||
        mod.keywords.some((kw) => kw.toLowerCase().includes(q))
      )
    }).map((mod) => ({
      id: `mod:${mod.id}`,
      group: DELIVERY_MODULE_GROUPS.find((g) => g.id === mod.group)?.label ?? '交付工作台',
      label: mod.label,
      description: mod.description,
      icon: mod.icon,
      active: mod.id === activeModule,
      run: () => {
        onSelectModule(mod.id)
        onOpenChange(false)
      }
    }))

    const workspaceActions = [
      {
        id: 'ws:workspaces',
        group: '研发工作区',
        label: '切换到 Agent 会话与工作区',
        description: 'T3 风格左侧会话流、多 Worktree、分屏终端与代码 Diff',
        icon: Layers,
        active: false,
        run: () => {
          onOpenChange(false)
          returnToOrcaWorkspaces()
        }
      },
      {
        id: 'ws:skills',
        group: '研发工作区',
        label: '管理本地 Agent Skills',
        description: '查看、配置与复用本机 Agent Skills 技能库',
        icon: Sparkles,
        active: false,
        run: () => {
          onOpenChange(false)
          openOrcaNativeSkills()
        }
      }
    ].filter(
      (action) =>
        !q ||
        action.label.toLowerCase().includes(q) ||
        action.description.toLowerCase().includes(q) ||
        action.id.includes(q)
    )

    return [...moduleEntries, ...workspaceActions]
  }, [activeModule, onOpenChange, onSelectModule, query])

  const clampedIndex = Math.min(selectedIndex, Math.max(0, items.length - 1))

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0))
    } else if (event.key === 'Enter' && items[clampedIndex]) {
      event.preventDefault()
      items[clampedIndex].run()
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setQuery('')
          setSelectedIndex(0)
        }
      }}
    >
      <DialogContent showCloseButton={false} className="max-w-xl gap-0 overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="快速跳转工作台模块、Agent 会话、项目、Jira、部署、端口..."
            className="w-full bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-3xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            ESC
          </button>
        </div>
        <div className="scrollbar-sleek flex max-h-[420px] flex-col gap-0.5 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-2xs text-muted-foreground">
              未匹配到模块或命令
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon
              const selected = idx === clampedIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.run}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                    selected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'
                  )}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {item.label}
                      </span>
                      <span className="shrink-0 text-3xs text-muted-foreground">{item.group}</span>
                    </div>
                    <p className="truncate text-2xs text-muted-foreground">{item.description}</p>
                  </div>
                  {item.active ? (
                    <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-3xs text-muted-foreground">
                      当前
                    </span>
                  ) : (
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/60" />
                  )}
                </button>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
