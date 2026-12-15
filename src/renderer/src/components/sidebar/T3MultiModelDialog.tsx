import React, { useState } from 'react'
import { Check, Layers, Play, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { useAllWorktrees } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  bootstrapOrcaWorkspacesFromDelivery,
  resolveQuickSessionPreferredSurface
} from '../delivery/lib/orca-bridge'

type RaceAgentOption = {
  id: Exclude<TuiAgent, 'blank'>
  label: string
  hint: string
}

const RACE_AGENTS: RaceAgentOption[] = [
  { id: 'codex', label: 'Codex', hint: 'OpenAI 代码专家' },
  { id: 'claude', label: 'Claude Code', hint: 'Anthropic 深度架构' },
  { id: 'antigravity', label: 'Antigravity', hint: 'Gemini 全栈执行' },
  { id: 'cursor', label: 'Cursor CLI', hint: '快速改码联调' }
]

export function T3MultiModelDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const allWorktrees = useAllWorktrees()
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const [selectedAgents, setSelectedAgents] = useState<Exclude<TuiAgent, 'blank'>[]>([
    'codex',
    'claude'
  ])
  const [targetWorktreeId, setTargetWorktreeId] = useState('')
  const [prompt, setPrompt] = useState('')
  const [launching, setLaunching] = useState(false)

  const resolvedWorktreeId = targetWorktreeId || activeWorktreeId || allWorktrees[0]?.id || ''

  const toggleAgent = (id: Exclude<TuiAgent, 'blank'>): void => {
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleLaunch = async (): Promise<void> => {
    const cleanPrompt = prompt.trim()
    if (!cleanPrompt || selectedAgents.length === 0 || launching) {
      return
    }
    setLaunching(true)
    try {
      await bootstrapOrcaWorkspacesFromDelivery()
      const state = useAppStore.getState()
      const fallbackId =
        resolvedWorktreeId || Object.values(state.worktreesByRepo).flat()[0]?.id || ''
      if (!fallbackId) {
        toast.error('请先在左侧「项目」中添加至少一个本地工作区')
        return
      }
      state.setActiveView('terminal')
      activateAndRevealWorkspace(fallbackId, { navigationIntent: 'user-open' })
      for (const [idx, agent] of selectedAgents.entries()) {
        const preferredSurface = resolveQuickSessionPreferredSurface(agent, state.settings)
        launchAgentInNewTabWithOutcome({
          requestId: createNonSecureContextUuid(),
          agent,
          ...(preferredSurface ? { preferredSurface } : {}),
          prompt: cleanPrompt,
          worktreeId: fallbackId,
          activate: idx === 0
        })
      }
      toast.success(`已并行拉起 ${selectedAgents.length} 个模型标签页对比执行`, {
        id: 'race-launch',
        duration: 2000
      })
      setPrompt('')
      onOpenChange(false)
    } finally {
      setLaunching(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <Zap className="size-4" />
            同指令多模型并行对比（T3 Race）
          </DialogTitle>
          <DialogDescription className="text-2xs">
            用同一条任务指令同时拉起多个本地 Agent，在多标签页中并行执行并对比方案与代码质量。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-3xs font-medium text-muted-foreground">
              选择参与并行的模型（建议 2~3 个）
            </span>
            <div className="grid grid-cols-2 gap-2">
              {RACE_AGENTS.map((item) => {
                const picked = selectedAgents.includes(item.id)
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleAgent(item.id)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-colors',
                      picked
                        ? 'border-foreground/40 bg-accent text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-accent/40'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <AgentIcon agent={item.id} size={15} />
                      <div className="min-w-0">
                        <div className="truncate text-2xs font-medium text-foreground">
                          {item.label}
                        </div>
                        <div className="truncate text-3xs text-muted-foreground">{item.hint}</div>
                      </div>
                    </div>
                    {picked ? <Check className="size-3.5 shrink-0 text-foreground" /> : null}
                  </button>
                )
              })}
            </div>
          </div>

          {allWorktrees.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-3xs font-medium text-muted-foreground">目标工作区</span>
              <T3Select
                value={resolvedWorktreeId}
                onValueChange={setTargetWorktreeId}
                variant="default"
                searchable
                searchPlaceholder="搜索工作区..."
                options={allWorktrees.map((wt) => ({
                  value: wt.id,
                  label: wt.displayName,
                  description: wt.branch || wt.path.split('/').at(-1)
                }))}
                className="w-full"
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <span className="text-3xs font-medium text-muted-foreground">
              任务指令（⌘+Enter 启动）
            </span>
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void handleLaunch()
                }
              }}
              placeholder="例如：排查登录态刷新并发竞态问题，给出最小改动修复方案与单元测试..."
              className="min-h-[110px] text-xs md:text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="inline-flex items-center gap-1 text-3xs text-muted-foreground">
              <Layers className="size-3" />
              将在当前工作区同时创建 {selectedAgents.length} 个原生对话标签
            </span>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-2xs"
              disabled={!prompt.trim() || selectedAgents.length === 0 || launching}
              onClick={() => void handleLaunch()}
            >
              <Play className="size-3.5" />
              并行启动 ({selectedAgents.length})
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
