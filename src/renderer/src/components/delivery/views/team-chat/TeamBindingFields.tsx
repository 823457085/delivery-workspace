import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import {
  inspectBindingHealth,
  resolveDefaultEffortForModel,
  TEAM_EFFORT_LABELS
} from './team-chat-model-presets'
import type { TeamBinding, TeamRuntimeOption } from './team-chat-types'

export function TeamBindingFields({
  kind,
  binding,
  primaryProvider,
  runtimes,
  onChange
}: {
  kind: 'primary' | 'fallback'
  binding: TeamBinding | null | undefined
  primaryProvider?: string
  runtimes: TeamRuntimeOption[]
  onChange: (next: TeamBinding | null) => void
}): React.JSX.Element {
  const isPrimary = kind === 'primary'
  const runtime = runtimes.find((r) => r.provider === binding?.provider)
  const modelOption =
    runtime?.models?.find((m) => m.id === (binding?.model || '')) ??
    (binding?.catalogAlias?.id
      ? runtime?.models?.find((m) => m.id === binding.catalogAlias?.id)
      : undefined)
  const hasEmptyDefaultModel = Boolean(runtime?.models?.some((m) => m.id === ''))
  const efforts = modelOption?.efforts ?? []
  const issue = isPrimary || binding ? inspectBindingHealth(binding, runtimes, isPrimary) : null
  const sameProviderWarning =
    !isPrimary &&
    Boolean(primaryProvider && binding?.provider && primaryProvider === binding.provider)

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card/30 p-3">
      <div className={cn('grid gap-3', efforts.length > 0 ? 'grid-cols-3' : 'grid-cols-2')}>
        <div className="flex flex-col gap-1">
          <label className="text-3xs font-medium text-muted-foreground">
            {isPrimary ? '主执行器' : '备用执行器'}
          </label>
          <T3Select
            value={binding?.provider || ''}
            onValueChange={(val) => {
              if (!val) {
                onChange(null)
                return
              }
              const rt = runtimes.find((r) => r.provider === val)
              const nextModel = rt?.defaultModel || ''
              onChange({
                provider: val,
                model: nextModel,
                reasoningEffort: resolveDefaultEffortForModel(rt, nextModel, 'high')
              })
            }}
            variant="default"
            searchable={false}
            placeholder={isPrimary ? '请选择执行器' : '不使用备用模型'}
            options={[
              { value: '', label: isPrimary ? '请选择执行器' : '不使用备用模型' },
              ...runtimes.map((rt) => ({
                value: rt.provider,
                label: `${rt.label}${rt.ready === false ? '（未就绪）' : ''}`
              }))
            ]}
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-3xs font-medium text-muted-foreground">
            {isPrimary ? '主模型' : '备用模型'}
          </label>
          {binding?.provider && runtime?.models?.length ? (
            <T3Select
              value={modelOption?.id ?? (binding?.model || '')}
              onValueChange={(val) =>
                onChange({
                  provider: binding?.provider || runtime.provider,
                  model: val,
                  reasoningEffort: resolveDefaultEffortForModel(
                    runtime,
                    val,
                    binding?.reasoningEffort || 'high'
                  )
                })
              }
              variant="default"
              options={[
                ...(hasEmptyDefaultModel ? [{ value: '', label: 'CLI 默认模型' }] : []),
                ...runtime.models
                  .filter((mod) => mod.id !== '')
                  .map((mod) => ({
                    value: mod.id,
                    label: mod.label || mod.id
                  }))
              ]}
              className="w-full font-mono"
            />
          ) : (
            <Input
              disabled={!binding?.provider}
              value={binding?.model || ''}
              onChange={(e) =>
                onChange({
                  provider: binding?.provider || '',
                  model: e.target.value,
                  reasoningEffort: binding?.reasoningEffort || ''
                })
              }
              placeholder={
                binding?.provider
                  ? '模型 ID（留空用默认）'
                  : isPrimary
                    ? '请先选择主执行器'
                    : '未启用备用模型'
              }
              className="h-8 font-mono text-xs md:text-xs"
            />
          )}
        </div>

        {efforts.length > 0 ? (
          <div className="flex flex-col gap-1">
            <label className="text-3xs font-medium text-muted-foreground">
              {isPrimary ? '推理强度' : '备用强度'}
            </label>
            <T3Select
              value={binding?.reasoningEffort || ''}
              onValueChange={(val) =>
                onChange({
                  provider: binding?.provider || runtime?.provider || '',
                  model: binding?.model || '',
                  reasoningEffort: val,
                  ...(binding?.catalogAlias ? { catalogAlias: binding.catalogAlias } : {})
                })
              }
              variant="default"
              searchable={false}
              options={efforts.map((ef) => ({
                value: ef,
                label: TEAM_EFFORT_LABELS[ef] || ef
              }))}
              className="w-full"
            />
          </div>
        ) : null}
      </div>

      {issue ? (
        <div
          className={cn(
            'flex items-center gap-1.5 text-3xs',
            issue.severity === 'error' ? 'text-destructive' : 'text-amber-500'
          )}
        >
          <AlertTriangle className="size-3 shrink-0" />
          <span>{issue.message}</span>
        </div>
      ) : sameProviderWarning ? (
        <div className="flex items-center gap-1.5 text-3xs text-amber-500">
          <AlertTriangle className="size-3 shrink-0" />
          <span>主备使用同一执行器，建议备用切到其他执行器以防单一渠道限流。</span>
        </div>
      ) : null}
    </div>
  )
}
