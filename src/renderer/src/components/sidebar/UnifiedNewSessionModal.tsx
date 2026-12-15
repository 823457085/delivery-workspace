import React, { useEffect, useMemo, useState } from 'react'
import { FolderOpen, MessageSquare, Play, Sparkles, Users, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select, type T3SelectOption } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from '@/lib/class-names'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useDeliveryProjectCatalog } from '../delivery/lib/delivery-project-catalog'
import { refreshTeamDashboard, useTeamChatState } from '../delivery/lib/team-chat-store'
import type { TeamAccessMode } from '../delivery/views/team-chat/team-chat-types'
import { UnifiedNewSessionModeFields, type PickableAgent } from './UnifiedNewSessionModeFields'
import {
  closeUnifiedNewSessionModal,
  setUnifiedNewSessionMode,
  useUnifiedNewSessionModalState,
  type UnifiedNewSessionMode
} from './unified-new-session-state'
import { submitUnifiedNewSession } from './unified-new-session-submit'
import {
  loadInitialRaceModels,
  loadPreferredQuickAgent,
  loadPreferredQuickModel,
  savePreferredQuickAgent,
  savePreferredQuickModel,
  useQuickAgentModels
} from './use-quick-agent-models'

const MODE_TABS: { id: UnifiedNewSessionMode; label: string; icon: React.ReactNode }[] = [
  { id: 'chat', label: '单聊会话', icon: <MessageSquare className="size-3.5" /> },
  { id: 'team', label: '团队群聊', icon: <Users className="size-3.5" /> },
  { id: 'race', label: '多模型对比', icon: <Zap className="size-3.5" /> }
]

export function UnifiedNewSessionModal(): React.JSX.Element {
  const modal = useUnifiedNewSessionModalState()
  const { projects: catalogProjects } = useDeliveryProjectCatalog()
  const teamStore = useTeamChatState()

  const [projectPath, setProjectPath] = useState('')
  const [singleAgent, setSingleAgent] = useState<PickableAgent>(loadPreferredQuickAgent)
  const [selectedModel, setSelectedModel] = useState<string>(
    () => loadPreferredQuickModel(loadPreferredQuickAgent()).model
  )
  const [selectedEffort, setSelectedEffort] = useState<string>(
    () => loadPreferredQuickModel(loadPreferredQuickAgent()).effort
  )
  const [isolateWorktree, setIsolateWorktree] = useState(false)
  const [raceAgents, setRaceAgents] = useState<PickableAgent[]>(['codex', 'claude'])
  const [raceModelByAgent, setRaceModelByAgent] =
    useState<Partial<Record<PickableAgent, string>>>(loadInitialRaceModels)
  const [recipientId, setRecipientId] = useState('all')
  const [accessMode, setAccessMode] = useState<TeamAccessMode>('full')
  const [prompt, setPrompt] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const singleCatalog = useQuickAgentModels(singleAgent, modal.open && modal.mode === 'chat')

  // Seed form only when the modal is newly opened — never reset on mode tab switch or async teamStore.loaded.
  useEffect(() => {
    if (!modal.open) {
      return
    }
    setProjectPath(modal.projectPath || '')
    setPrompt(modal.prompt || '')
    setIsolateWorktree(false)
    setRecipientId('all')
    setAccessMode('full')
  }, [modal.open, modal.openSeq, modal.projectPath, modal.prompt])

  useEffect(() => {
    if (modal.open && modal.mode === 'team' && !teamStore.loaded) {
      void refreshTeamDashboard(true)
    }
  }, [modal.mode, modal.open, teamStore.loaded])

  const projectOptions = useMemo<T3SelectOption[]>(() => {
    const list: T3SelectOption[] = [
      {
        value: '',
        label: '不绑定项目 · 通用对话',
        description: '直接开聊，不创建 Git 分支或工作树',
        icon: <Sparkles className="size-3.5" />
      },
      ...catalogProjects.map((group) => ({
        value: group.primaryPath,
        label: group.name,
        description: `${group.primaryBranch} · ${group.primaryPath}`,
        badge: group.checkouts.length > 1 ? `${group.checkouts.length}` : undefined,
        icon: <FolderOpen className="size-3.5 opacity-80" />
      }))
    ]
    if (projectPath && !list.some((opt) => opt.value === projectPath)) {
      list.splice(1, 0, {
        value: projectPath,
        label: modal.projectName || projectPath.split('/').at(-1) || projectPath,
        description: projectPath,
        icon: <FolderOpen className="size-3.5 opacity-80" />
      })
    }
    return list
  }, [catalogProjects, modal.projectName, projectPath])

  const selectedProjectLabel = useMemo(() => {
    if (!projectPath) {
      return ''
    }
    const found = catalogProjects.find((g) => g.primaryPath === projectPath)
    return found?.name || modal.projectName || projectPath.split('/').at(-1) || ''
  }, [catalogProjects, modal.projectName, projectPath])

  const enabledMembers = useMemo(
    () => (teamStore.config?.members ?? []).filter((m) => m.enabled),
    [teamStore.config?.members]
  )

  const toggleRaceAgent = (id: PickableAgent): void => {
    setRaceAgents((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handlePickSingleAgent = (id: PickableAgent): void => {
    setSingleAgent(id)
    const saved = loadPreferredQuickModel(id)
    setSelectedModel(saved.model)
    setSelectedEffort(saved.effort)
    savePreferredQuickAgent(id)
  }

  const handleSelectModel = (model: string): void => {
    setSelectedModel(model)
    setRaceModelByAgent((prev) => ({ ...prev, [singleAgent]: model }))
    const nextMeta = model
      ? singleCatalog.models.find((m) => m.id === model)
      : (singleCatalog.models.find((m) => m.isDefault) ?? singleCatalog.models[0])
    const keepEffort = Boolean(
      selectedEffort && nextMeta?.efforts.some((e) => e.value === selectedEffort)
    )
    const nextEffort = keepEffort ? selectedEffort : ''
    if (!keepEffort) {
      setSelectedEffort('')
    }
    savePreferredQuickModel(singleAgent, { model, effort: nextEffort })
  }

  const handleSelectEffort = (effort: string): void => {
    setSelectedEffort(effort)
    savePreferredQuickModel(singleAgent, { model: selectedModel, effort })
  }

  const handleRaceModelChange = (agent: PickableAgent, model: string): void => {
    setRaceModelByAgent((prev) => ({ ...prev, [agent]: model }))
    if (agent === singleAgent) {
      setSelectedModel(model)
    }
    const existing = loadPreferredQuickModel(agent)
    savePreferredQuickModel(agent, { ...existing, model })
  }

  const handleSubmit = async (): Promise<void> => {
    if (submitting) {
      return
    }
    setSubmitting(true)
    try {
      const ok = await submitUnifiedNewSession({
        mode: modal.mode,
        projectPath,
        selectedProjectLabel,
        singleAgent,
        selectedModel,
        selectedEffort,
        singleCatalogModels: singleCatalog.models,
        isolateWorktree,
        raceAgents,
        raceModelByAgent,
        recipientId,
        accessMode,
        prompt
      })
      if (ok) {
        closeUnifiedNewSessionModal()
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '启动对话失败')
    } finally {
      setSubmitting(false)
    }
  }

  const primaryDisabled =
    submitting || (modal.mode === 'race' && (raceAgents.length === 0 || !prompt.trim()))

  return (
    <Dialog
      open={modal.open}
      onOpenChange={(open) => {
        if (!open && !submitting) {
          closeUnifiedNewSessionModal()
        }
      }}
    >
      <DialogContent
        busy={submitting}
        className="max-w-[540px] gap-4 p-5"
        data-unified-new-session-modal=""
      >
        <DialogHeader className="gap-1">
          <DialogTitle className="text-[15px] font-semibold">新建对话与协作</DialogTitle>
          <DialogDescription className="text-2xs">
            选择单 Agent 对话、多角色团队群聊或多模型并行对比，直接关联真实项目目录。
          </DialogDescription>
        </DialogHeader>

        <div
          role="tablist"
          aria-label="新建模式切换"
          className="grid grid-cols-3 rounded-lg border border-border bg-muted/40 p-1"
        >
          {MODE_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={modal.mode === item.id}
              data-new-session-mode={item.id}
              onClick={() => setUnifiedNewSessionMode(item.id)}
              className={cn(
                'flex h-7 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors',
                modal.mode === item.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-3xs font-medium text-muted-foreground">目标项目</span>
            <T3Select
              value={projectPath}
              onValueChange={setProjectPath}
              options={projectOptions}
              variant="default"
              searchable
              searchPlaceholder="搜索项目名、分支或路径..."
              ariaLabel="选择目标项目"
              className="w-full"
            />
          </div>

          <UnifiedNewSessionModeFields
            modalOpen={modal.open}
            mode={modal.mode}
            projectPath={projectPath}
            singleAgent={singleAgent}
            singleCatalog={singleCatalog}
            selectedModel={selectedModel}
            selectedEffort={selectedEffort}
            isolateWorktree={isolateWorktree}
            raceAgents={raceAgents}
            raceModelByAgent={raceModelByAgent}
            recipientId={recipientId}
            accessMode={accessMode}
            enabledMembers={enabledMembers}
            onPickSingleAgent={handlePickSingleAgent}
            onSelectModel={handleSelectModel}
            onSelectEffort={handleSelectEffort}
            onToggleIsolateWorktree={() => setIsolateWorktree((v) => !v)}
            onToggleRaceAgent={toggleRaceAgent}
            onRaceModelChange={handleRaceModelChange}
            onRecipientChange={setRecipientId}
            onAccessModeChange={setAccessMode}
            onApplyPrompt={setPrompt}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-3xs font-medium text-muted-foreground">
              {modal.mode === 'race'
                ? '统一任务指令（必填，⌘Enter 发送）'
                : modal.mode === 'team'
                  ? '首条任务目标（留空则进入群聊发起页，⌘Enter 立即发起）'
                  : '初始提问（可选，留空直接打开空对话，⌘Enter 发送）'}
            </span>
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (isImeOwnedKeyboardEvent(e)) {
                  return
                }
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault()
                  void handleSubmit()
                }
              }}
              placeholder={
                modal.mode === 'team'
                  ? '描述需要团队协同完成的需求、故障排查或代码审查目标...'
                  : '输入你想让 Agent 处理的任务，或留空直接进入对话...'
              }
              rows={3}
              className="resize-none text-xs md:text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={closeUnifiedNewSessionModal}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={primaryDisabled}
              onClick={() => void handleSubmit()}
            >
              <Play className="size-3.5" />
              {submitting
                ? '正在启动...'
                : modal.mode === 'team'
                  ? prompt.trim()
                    ? '发起团队群聊'
                    : '进入群聊发起页'
                  : modal.mode === 'race'
                    ? `并行启动 ${raceAgents.length} 个模型`
                    : projectPath && isolateWorktree
                      ? '配置隔离工作树'
                      : '开始对话'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
