import React, { useEffect, useState } from 'react'
import { Check, Save, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { roleBadgeStyle, TEAM_CAPABILITY_LABELS } from './team-chat-helpers'
import type { TeamConfig, TeamMember, TeamRuntimeOption } from './team-chat-types'

export function TeamMemberModal({
  open,
  config,
  runtimes,
  initialMemberId,
  saving,
  onClose,
  onSave
}: {
  open: boolean
  config: TeamConfig | null
  runtimes: TeamRuntimeOption[]
  initialMemberId?: string
  saving: boolean
  onClose: () => void
  onSave: (nextConfig: TeamConfig) => Promise<boolean>
}): React.JSX.Element | null {
  const [draft, setDraft] = useState<TeamConfig | null>(null)
  const [activeId, setActiveId] = useState('')

  useEffect(() => {
    if (open && config) {
      const cloned: TeamConfig = JSON.parse(JSON.stringify(config)) as TeamConfig
      setDraft(cloned)
      setActiveId(initialMemberId || cloned.members[0]?.id || '')
    }
  }, [config, initialMemberId, open])

  if (!open || !draft) {
    return null
  }

  const activeMember = draft.members.find((m) => m.id === activeId) ?? draft.members[0]

  const patchMember = (memberId: string, updater: (m: TeamMember) => TeamMember): void => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m) => (m.id === memberId ? updater(m) : m))
          }
        : prev
    )
  }

  const primaryRuntime = runtimes.find((r) => r.provider === activeMember?.binding?.provider)
  const fallbackRuntime = runtimes.find(
    (r) => r.provider === activeMember?.fallbackBinding?.provider
  )

  const handleSave = async (): Promise<void> => {
    if (!draft.name.trim()) {
      return
    }
    const ok = await onSave(draft)
    if (ok) {
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex h-[min(640px,86vh)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-muted-foreground" />
            <h2 className="text-[14px] font-semibold text-foreground">团队岗位与模型配置</h2>
            <span className="text-3xs text-muted-foreground">
              （按岗位顺序接力协作，额度受限时自动切备用模型）
            </span>
          </div>
          <Button type="button" variant="ghost" size="icon-xs" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex w-[250px] shrink-0 flex-col border-r border-border bg-card/30 p-3">
            <label className="mb-1 text-3xs font-medium text-muted-foreground">团队名称</label>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="mb-3 h-8 text-2xs"
            />
            <div className="mb-1.5 text-3xs font-medium text-muted-foreground">
              团队岗位 ({draft.members.filter((m) => m.enabled).length}/{draft.members.length} 启用)
            </div>
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
              {draft.members.map((member) => {
                const badge = roleBadgeStyle(member.id)
                const selected = member.id === activeMember?.id
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => setActiveId(member.id)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors',
                      selected ? 'bg-accent text-foreground' : 'hover:bg-accent/45',
                      !member.enabled && 'opacity-50'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold',
                        badge.className
                      )}
                    >
                      {badge.letter}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-2xs font-medium text-foreground">
                        {member.name}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {member.binding?.provider
                          ? `${member.binding.provider} · ${member.binding.model || 'default'}`
                          : '未绑定模型'}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {activeMember ? (
            <div className="scrollbar-sleek flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'flex size-8 items-center justify-center rounded-lg border text-xs font-semibold',
                      roleBadgeStyle(activeMember.id).className
                    )}
                  >
                    {roleBadgeStyle(activeMember.id).letter}
                  </span>
                  <div>
                    <div className="text-[14px] font-semibold text-foreground">
                      {activeMember.name}
                    </div>
                    <div className="text-3xs text-muted-foreground">
                      分工：
                      {TEAM_CAPABILITY_LABELS[activeMember.capability || ''] ||
                        activeMember.capability ||
                        '协作'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    patchMember(activeMember.id, (m) => ({ ...m, enabled: !m.enabled }))
                  }
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-2xs font-medium transition-colors',
                    activeMember.enabled
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                      : 'border-border bg-muted text-muted-foreground'
                  )}
                >
                  {activeMember.enabled ? <Check className="size-3.5" /> : null}
                  {activeMember.enabled ? '已启用参与群聊' : '已停用'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-3xs font-medium text-muted-foreground">主执行器</label>
                  <T3Select
                    value={activeMember.binding?.provider || ''}
                    onValueChange={(val) => {
                      const rt = runtimes.find((r) => r.provider === val)
                      patchMember(activeMember.id, (m) => ({
                        ...m,
                        binding: {
                          provider: val,
                          model: rt?.defaultModel || '',
                          reasoningEffort: ''
                        }
                      }))
                    }}
                    variant="default"
                    searchable={false}
                    placeholder="请选择执行器"
                    options={[
                      { value: '', label: '请选择执行器' },
                      ...runtimes.map((rt) => ({
                        value: rt.provider,
                        label: `${rt.label}${rt.ready === false ? '（未就绪）' : ''}`
                      }))
                    ]}
                    className="w-full"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-3xs font-medium text-muted-foreground">主模型</label>
                  {primaryRuntime?.models?.length ? (
                    <T3Select
                      value={activeMember.binding?.model || ''}
                      onValueChange={(val) =>
                        patchMember(activeMember.id, (m) => ({
                          ...m,
                          binding: {
                            provider: m.binding?.provider || primaryRuntime.provider,
                            model: val,
                            reasoningEffort: m.binding?.reasoningEffort || ''
                          }
                        }))
                      }
                      variant="default"
                      options={[
                        { value: '', label: 'CLI 默认模型' },
                        ...primaryRuntime.models.map((mod) => ({
                          value: mod.id,
                          label: mod.label || mod.id
                        }))
                      ]}
                      className="w-full font-mono"
                    />
                  ) : (
                    <Input
                      value={activeMember.binding?.model || ''}
                      onChange={(e) =>
                        patchMember(activeMember.id, (m) => ({
                          ...m,
                          binding: {
                            provider: m.binding?.provider || '',
                            model: e.target.value,
                            reasoningEffort: m.binding?.reasoningEffort || ''
                          }
                        }))
                      }
                      placeholder="模型 ID（留空用默认）"
                      className="h-8 font-mono text-2xs"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-3xs font-medium text-muted-foreground">备用执行器</label>
                  <T3Select
                    value={activeMember.fallbackBinding?.provider || ''}
                    onValueChange={(val) => {
                      const rt = runtimes.find((r) => r.provider === val)
                      patchMember(activeMember.id, (m) => ({
                        ...m,
                        fallbackBinding: val
                          ? { provider: val, model: rt?.defaultModel || '', reasoningEffort: '' }
                          : null
                      }))
                    }}
                    variant="default"
                    searchable={false}
                    options={[
                      { value: '', label: '不使用备用模型' },
                      ...runtimes.map((rt) => ({
                        value: rt.provider,
                        label: rt.label
                      }))
                    ]}
                    className="w-full"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-3xs font-medium text-muted-foreground">备用模型</label>
                  {activeMember.fallbackBinding?.provider && fallbackRuntime?.models?.length ? (
                    <T3Select
                      value={activeMember.fallbackBinding.model || ''}
                      onValueChange={(val) =>
                        patchMember(activeMember.id, (m) => ({
                          ...m,
                          fallbackBinding: m.fallbackBinding
                            ? { ...m.fallbackBinding, model: val }
                            : null
                        }))
                      }
                      variant="default"
                      options={[
                        { value: '', label: 'CLI 默认模型' },
                        ...fallbackRuntime.models.map((mod) => ({
                          value: mod.id,
                          label: mod.label || mod.id
                        }))
                      ]}
                      className="w-full font-mono"
                    />
                  ) : (
                    <Input
                      disabled={!activeMember.fallbackBinding?.provider}
                      value={activeMember.fallbackBinding?.model || ''}
                      onChange={(e) =>
                        patchMember(activeMember.id, (m) => ({
                          ...m,
                          fallbackBinding: m.fallbackBinding
                            ? { ...m.fallbackBinding, model: e.target.value }
                            : null
                        }))
                      }
                      placeholder="未启用备用模型"
                      className="h-8 font-mono text-2xs"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-3xs font-medium text-muted-foreground">岗位主要职责</label>
                <Textarea
                  value={activeMember.instructions || ''}
                  onChange={(e) =>
                    patchMember(activeMember.id, (m) => ({ ...m, instructions: e.target.value }))
                  }
                  rows={5}
                  className="text-2xs leading-relaxed"
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-card/40 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-2xs"
            onClick={onClose}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-2xs"
            disabled={saving || !draft.name.trim()}
            onClick={() => void handleSave()}
          >
            <Save className="size-3.5" />
            {saving ? '保存中...' : '保存团队配置'}
          </Button>
        </div>
      </div>
    </div>
  )
}
