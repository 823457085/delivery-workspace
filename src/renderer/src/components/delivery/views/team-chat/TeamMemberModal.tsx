import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, Save, Sparkles, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { loadTeamRuntimes, refreshTeamDashboard } from '../../lib/team-chat-store'
import { roleBadgeStyle, TEAM_CAPABILITY_LABELS } from './team-chat-helpers'
import { buildRecommendedMemberBindings, inspectBindingHealth } from './team-chat-model-presets'
import { TeamBindingFields } from './TeamBindingFields'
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
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      setDraft(null)
      return
    }
    const justOpened = !wasOpenRef.current
    if (justOpened) {
      wasOpenRef.current = true
      void loadTeamRuntimes()
      if (!config) {
        void refreshTeamDashboard(true)
      }
    }
    if (config && (justOpened || !draft)) {
      const cloned: TeamConfig = JSON.parse(JSON.stringify(config)) as TeamConfig
      setDraft(cloned)
      setActiveId(initialMemberId || cloned.members[0]?.id || '')
    }
  }, [config, draft, initialMemberId, open])

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open, saving])

  const memberIssues = useMemo(() => {
    const map = new Map<string, ReturnType<typeof inspectBindingHealth>>()
    for (const member of draft?.members ?? []) {
      const primaryIssue = inspectBindingHealth(member.binding, runtimes, true)
      const fallbackIssue = member.fallbackBinding
        ? inspectBindingHealth(member.fallbackBinding, runtimes, false)
        : null
      map.set(
        member.id,
        primaryIssue?.severity === 'error'
          ? primaryIssue
          : fallbackIssue?.severity === 'error'
            ? fallbackIssue
            : (primaryIssue ?? fallbackIssue)
      )
    }
    return map
  }, [draft?.members, runtimes])

  if (!open || !draft) {
    return null
  }

  const activeMember = draft.members.find((m) => m.id === activeId) ?? draft.members[0]
  const invalidCount = draft.members.filter(
    (m) => m.enabled && memberIssues.get(m.id)?.severity === 'error'
  ).length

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

  const handleApplyRecommended = (): void => {
    if (runtimes.length === 0) {
      toast.error('尚未读取到本机可用模型目录，请稍后重试')
      return
    }
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            members: buildRecommendedMemberBindings(prev.members, runtimes)
          }
        : prev
    )
    toast.success('已按本机最新可用模型填入推荐搭配（跨执行器容灾 + 均衡推理档位），点击保存生效')
  }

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
        className="flex h-[min(660px,88vh)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Users className="size-4 shrink-0 text-muted-foreground" />
            <h2 className="shrink-0 text-[14px] font-semibold text-foreground">
              团队岗位与模型配置
            </h2>
            <span className="truncate text-3xs text-muted-foreground">
              （建议主备跨执行器容灾，日常推理选 high/medium 提速）
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-3xs"
              onClick={handleApplyRecommended}
              title="按当前本机就绪执行器与最新旗舰/主力模型自动分配各岗位主备搭配"
            >
              <Sparkles className="size-3.5" />
              一键推荐搭配
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {invalidCount > 0 ? (
          <div className="flex items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-5 py-2 text-2xs text-destructive">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" />
              当前有 {invalidCount}{' '}
              个已启用岗位绑定了未就绪或已下线模型，发起群聊时可能报错或被降级。
            </span>
            <button
              type="button"
              onClick={handleApplyRecommended}
              className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
            >
              立即一键修复
            </button>
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex w-[264px] shrink-0 flex-col border-r border-border bg-card/30 p-3">
            <label className="mb-1 text-3xs font-medium text-muted-foreground">团队名称</label>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="mb-3 h-8 text-xs md:text-xs"
            />
            <div className="mb-1.5 text-3xs font-medium text-muted-foreground">
              团队岗位 ({draft.members.filter((m) => m.enabled).length}/{draft.members.length} 启用)
            </div>
            <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
              {draft.members.map((member) => {
                const badge = roleBadgeStyle(member.id)
                const selected = member.id === activeMember?.id
                const issue = memberIssues.get(member.id)
                const effortTag = member.binding?.reasoningEffort
                  ? ` · ${member.binding.reasoningEffort}`
                  : ''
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
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-2xs font-medium text-foreground">
                          {member.name}
                        </span>
                        {issue?.severity === 'error' ? (
                          <span className="shrink-0 rounded bg-destructive/15 px-1 py-px text-[9.5px] font-medium text-destructive">
                            失效
                          </span>
                        ) : issue?.severity === 'warning' ? (
                          <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                        ) : null}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {member.binding?.provider
                          ? `${member.binding.provider} · ${member.binding.model || 'default'}${effortTag}`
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

              <TeamBindingFields
                kind="primary"
                binding={activeMember.binding}
                runtimes={runtimes}
                onChange={(next) =>
                  patchMember(activeMember.id, (m) => ({ ...m, binding: next ?? undefined }))
                }
              />

              <TeamBindingFields
                kind="fallback"
                binding={activeMember.fallbackBinding}
                primaryProvider={activeMember.binding?.provider}
                runtimes={runtimes}
                onChange={(next) =>
                  patchMember(activeMember.id, (m) => ({ ...m, fallbackBinding: next }))
                }
              />

              <div className="flex flex-col gap-1">
                <label className="text-3xs font-medium text-muted-foreground">岗位主要职责</label>
                <Textarea
                  value={activeMember.instructions || ''}
                  onChange={(e) =>
                    patchMember(activeMember.id, (m) => ({ ...m, instructions: e.target.value }))
                  }
                  rows={5}
                  className="text-xs leading-relaxed md:text-xs"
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
