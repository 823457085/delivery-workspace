import React, { useMemo } from 'react'
import { Check, Cpu, Gauge, GitBranch, Loader2, RefreshCw, Shield, Users } from 'lucide-react'
import { T3Select, type T3SelectOption } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { TEAM_QUICK_PROMPTS } from '../delivery/views/team-chat/team-chat-helpers'
import type { TeamAccessMode, TeamMember } from '../delivery/views/team-chat/team-chat-types'
import type { UnifiedNewSessionMode } from './unified-new-session-state'
import {
  useQuickAgentModels,
  type QuickAgentCatalogState,
  type QuickAgentModelOption
} from './use-quick-agent-models'

export type PickableAgent = Exclude<TuiAgent, 'blank'>

export const NEW_SESSION_AGENT_OPTIONS: { id: PickableAgent; label: string; hint: string }[] = [
  { id: 'claude', label: 'Claude Code', hint: '深度架构与编码' },
  { id: 'codex', label: 'Codex', hint: '高精度改码与重构' },
  { id: 'antigravity', label: 'Antigravity', hint: '全栈工具与多步执行' },
  { id: 'cursor', label: 'Cursor CLI', hint: '轻量快速联调' }
]

function buildModelSelectOptions(
  models: readonly QuickAgentModelOption[],
  selectedModel: string
): T3SelectOption[] {
  const defaultModel = models.find((m) => m.isDefault) ?? models[0]
  const list: T3SelectOption[] = [
    {
      value: '',
      label: defaultModel ? `默认模型 · ${defaultModel.label}` : '默认模型',
      description: defaultModel
        ? `跟随当前 Agent 默认配置（${defaultModel.id}）`
        : '跟随 Agent 默认模型'
    },
    ...models.map((item) => ({
      value: item.id,
      label: item.label,
      description: item.description || item.id,
      badge: item.isDefault ? '默认' : item.isLegacy ? '旧版' : undefined
    }))
  ]
  if (selectedModel && !models.some((m) => m.id === selectedModel)) {
    list.splice(1, 0, {
      value: selectedModel,
      label: selectedModel,
      description: '已记住的模型 ID'
    })
  }
  return list
}

function RaceAgentModelRow({
  agent,
  label,
  open,
  value,
  onChange
}: {
  agent: PickableAgent
  label: string
  open: boolean
  value: string
  onChange: (nextModel: string) => void
}): React.JSX.Element {
  const catalog = useQuickAgentModels(agent, open)
  const options = useMemo(
    () => buildModelSelectOptions(catalog.models, value),
    [catalog.models, value]
  )
  return (
    <div className="flex items-center gap-2">
      <div className="flex w-28 shrink-0 items-center gap-1.5 text-2xs text-foreground/90">
        <AgentIcon agent={agent} size={14} />
        <span className="truncate font-medium">{label}</span>
      </div>
      <T3Select
        value={value}
        onValueChange={onChange}
        options={options}
        variant="compact"
        searchable={options.length > 6}
        searchPlaceholder={`搜索 ${label} 模型...`}
        ariaLabel={`选择 ${label} 模型`}
        className="min-w-0 flex-1"
      />
      {catalog.loading ? (
        <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
      ) : null}
    </div>
  )
}

export function UnifiedNewSessionModeFields({
  modalOpen,
  mode,
  projectPath,
  singleAgent,
  singleCatalog,
  selectedModel,
  selectedEffort,
  isolateWorktree,
  raceAgents,
  raceModelByAgent,
  recipientId,
  accessMode,
  enabledMembers,
  onPickSingleAgent,
  onSelectModel,
  onSelectEffort,
  onToggleIsolateWorktree,
  onToggleRaceAgent,
  onRaceModelChange,
  onRecipientChange,
  onAccessModeChange,
  onApplyPrompt
}: {
  modalOpen: boolean
  mode: UnifiedNewSessionMode
  projectPath: string
  singleAgent: PickableAgent
  singleCatalog: QuickAgentCatalogState
  selectedModel: string
  selectedEffort: string
  isolateWorktree: boolean
  raceAgents: PickableAgent[]
  raceModelByAgent: Partial<Record<PickableAgent, string>>
  recipientId: string
  accessMode: TeamAccessMode
  enabledMembers: TeamMember[]
  onPickSingleAgent: (id: PickableAgent) => void
  onSelectModel: (model: string) => void
  onSelectEffort: (effort: string) => void
  onToggleIsolateWorktree: () => void
  onToggleRaceAgent: (id: PickableAgent) => void
  onRaceModelChange: (agent: PickableAgent, model: string) => void
  onRecipientChange: (next: string) => void
  onAccessModeChange: (next: TeamAccessMode) => void
  onApplyPrompt: (text: string) => void
}): React.JSX.Element {
  const modelOptions = useMemo(
    () => buildModelSelectOptions(singleCatalog.models, selectedModel),
    [singleCatalog.models, selectedModel]
  )

  const activeModelMeta = useMemo(() => {
    if (selectedModel) {
      return singleCatalog.models.find((m) => m.id === selectedModel)
    }
    return singleCatalog.models.find((m) => m.isDefault) ?? singleCatalog.models[0]
  }, [selectedModel, singleCatalog.models])

  const effortOptions = useMemo<T3SelectOption[]>(() => {
    const efforts = activeModelMeta?.efforts ?? []
    if (efforts.length === 0) {
      return []
    }
    const defaultChoice = activeModelMeta?.defaultEffort
      ? efforts.find((e) => e.value === activeModelMeta.defaultEffort)
      : undefined
    return [
      {
        value: '',
        label: defaultChoice ? `默认 (${defaultChoice.label})` : '默认强度',
        description: '遵循当前模型默认推理档位'
      },
      ...efforts.map((choice) => ({
        value: choice.value,
        label: choice.label,
        badge: choice.value === activeModelMeta?.defaultEffort ? '默认' : undefined
      }))
    ]
  }, [activeModelMeta])

  const effectiveEffortValue = useMemo(() => {
    if (!selectedEffort || effortOptions.length === 0) {
      return ''
    }
    return effortOptions.some((opt) => opt.value === selectedEffort) ? selectedEffort : ''
  }, [effortOptions, selectedEffort])

  if (mode === 'chat') {
    return (
      <>
        <div className="flex flex-col gap-1.5">
          <span className="text-3xs font-medium text-muted-foreground">选择 Agent</span>
          <div className="grid grid-cols-2 gap-2">
            {NEW_SESSION_AGENT_OPTIONS.map((item) => {
              const active = singleAgent === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onPickSingleAgent(item.id)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                    active
                      ? 'border-foreground/50 bg-accent/80 text-foreground'
                      : 'border-border bg-card/40 text-muted-foreground hover:border-foreground/25 hover:text-foreground'
                  )}
                >
                  <AgentIcon agent={item.id} size={18} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-foreground">{item.label}</div>
                    <div className="truncate text-[10.5px] text-muted-foreground">{item.hint}</div>
                  </div>
                  {active ? <Check className="size-3.5 shrink-0 text-foreground" /> : null}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-3xs font-medium text-muted-foreground">选择模型</span>
            <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
              {singleCatalog.loading ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" />
                  正在获取实时模型...
                </span>
              ) : (
                <span>
                  {singleCatalog.isLive
                    ? `已同步 ${singleCatalog.models.length} 个模型`
                    : singleCatalog.models.length > 0
                      ? `内置 ${singleCatalog.models.length} 个模型`
                      : '使用默认模型'}
                </span>
              )}
              <button
                type="button"
                title="刷新模型列表"
                aria-label="刷新模型列表"
                disabled={singleCatalog.loading}
                onClick={singleCatalog.refresh}
                className="inline-flex size-4 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                <RefreshCw className={cn('size-2.5', singleCatalog.loading && 'animate-spin')} />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <T3Select
              value={selectedModel}
              onValueChange={onSelectModel}
              options={modelOptions}
              variant="default"
              searchable
              searchPlaceholder="搜索模型名称或 ID..."
              ariaLabel="选择模型"
              icon={<Cpu className="size-3.5 opacity-80" />}
              className="min-w-0 flex-1"
            />
            {effortOptions.length > 0 ? (
              <T3Select
                value={effectiveEffortValue}
                onValueChange={onSelectEffort}
                options={effortOptions}
                variant="default"
                searchable={false}
                ariaLabel="选择推理强度"
                icon={<Gauge className="size-3.5 opacity-80" />}
                className="w-[132px] shrink-0"
                contentClassName="w-[172px]"
              />
            ) : null}
          </div>
        </div>

        {projectPath ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/25 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2 text-2xs">
              <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate text-foreground/90">
                {isolateWorktree
                  ? '将打开工作树配置，为本次任务创建独立分支目录'
                  : '直接在该项目当前目录开启新对话，不额外建分支目录'}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleIsolateWorktree}
              className={cn(
                'shrink-0 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                isolateWorktree
                  ? 'border-foreground/40 bg-background text-foreground'
                  : 'border-border bg-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {isolateWorktree ? '隔离分支：开' : '隔离分支：关'}
            </button>
          </div>
        ) : null}
      </>
    )
  }

  if (mode === 'team') {
    return (
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-2">
          <T3Select
            value={recipientId}
            onValueChange={onRecipientChange}
            searchable={false}
            ariaLabel="选择协作对象"
            icon={<Users className="size-3.5" />}
            options={[
              {
                value: 'all',
                label: `发给全体成员 (${enabledMembers.length || 8}岗)`,
                description: '自动协同分析、实现与验证'
              },
              ...enabledMembers.map((m) => ({
                value: m.id,
                label: `只发给 ${m.name}`,
                description: m.binding?.model || undefined
              }))
            ]}
            contentClassName="w-[240px]"
          />
          <T3Select
            value={accessMode}
            onValueChange={(v) => onAccessModeChange(v as TeamAccessMode)}
            searchable={false}
            ariaLabel="选择权限范围"
            icon={<Shield className="size-3.5" />}
            options={[
              { value: 'full', label: '完全访问', description: '可跨目录检索与运行命令' },
              { value: 'workspace', label: '仅当前工作区', description: '仅读写绑定项目目录' }
            ]}
            contentClassName="w-[230px]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TEAM_QUICK_PROMPTS.map((tpl) => (
            <button
              key={tpl.code}
              type="button"
              onClick={() => onApplyPrompt(tpl.prompt)}
              className="rounded-md border border-border bg-card/60 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-1.5">
        <span className="text-3xs font-medium text-muted-foreground">
          选择参与并行对比的 Agent（建议 2~3 个）
        </span>
        <div className="grid grid-cols-2 gap-2">
          {NEW_SESSION_AGENT_OPTIONS.map((item) => {
            const picked = raceAgents.includes(item.id)
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleRaceAgent(item.id)}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                  picked
                    ? 'border-foreground/50 bg-accent/80 text-foreground'
                    : 'border-border bg-card/40 text-muted-foreground hover:border-foreground/25 hover:text-foreground'
                )}
              >
                <AgentIcon agent={item.id} size={18} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">{item.label}</div>
                  <div className="truncate text-[10.5px] text-muted-foreground">{item.hint}</div>
                </div>
                {picked ? <Check className="size-3.5 shrink-0 text-foreground" /> : null}
              </button>
            )
          })}
        </div>
      </div>

      {raceAgents.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-lg border border-border/80 bg-muted/20 p-2.5">
          <span className="text-3xs font-medium text-muted-foreground">
            指定各 Agent 模型（可选）
          </span>
          <div className="flex flex-col gap-1.5">
            {raceAgents.map((agentId) => {
              const meta = NEW_SESSION_AGENT_OPTIONS.find((item) => item.id === agentId)
              return (
                <RaceAgentModelRow
                  key={agentId}
                  agent={agentId}
                  label={meta?.label ?? agentId}
                  open={modalOpen && mode === 'race'}
                  value={raceModelByAgent[agentId] ?? ''}
                  onChange={(nextModel) => onRaceModelChange(agentId, nextModel)}
                />
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
