import React from 'react'
import { ArrowUpRight, FolderOpen, Settings2, Sparkles, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { roleBadgeStyle, TEAM_QUICK_PROMPTS, workspaceFolderName } from './team-chat-helpers'
import type { LocalProjectOption, TeamMember } from './team-chat-types'

export function TeamNewRoomLaunchpad({
  teamName,
  enabledMembers,
  recipientIds,
  projects,
  workspacePath,
  onWorkspacePathChange,
  onToggleRecipient,
  onEditMembers,
  onPickPrompt
}: {
  teamName: string
  enabledMembers: TeamMember[]
  recipientIds: string[]
  projects: LocalProjectOption[]
  workspacePath: string
  onWorkspacePathChange: (next: string) => void
  onToggleRecipient: (memberId: string) => void
  onEditMembers: (memberId?: string) => void
  onPickPrompt: (prompt: string, suggestedMemberIds?: readonly string[]) => void
}): React.JSX.Element {
  return (
    <div className="scrollbar-sleek flex-1 overflow-y-auto px-6 py-7">
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-3xs text-muted-foreground">
            <Users className="size-3.5" />
            多角色协作群聊 · {enabledMembers.length} 岗就绪
          </div>
          <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
            向 {teamName} 派发目标
          </h2>
          <p className="max-w-lg text-2xs leading-relaxed text-muted-foreground">
            默认由负责人自动拆解调度；点选下方成员可快速组成 1~N 人轻量小队，也可在输入框直接输入{' '}
            <span className="font-mono text-foreground">@成员</span> 点名协作。
          </p>

          {enabledMembers.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
              {enabledMembers.map((m) => {
                const badge = roleBadgeStyle(m.id)
                const active = recipientIds.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onToggleRecipient(m.id)}
                    title={`${m.name} · ${m.binding?.provider || 'default'}:${m.binding?.model || 'default'}（点击勾选/取消本轮小队）`}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-3xs transition-colors',
                      active
                        ? 'border-foreground/40 bg-accent font-medium text-foreground'
                        : 'border-border bg-card text-foreground/90 hover:border-foreground/30'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-full border text-[9px] font-semibold',
                        badge.className
                      )}
                    >
                      {badge.letter}
                    </span>
                    <span>{m.name}</span>
                    {m.binding?.model ? (
                      <span className="hidden max-w-[96px] truncate font-mono text-[9.5px] text-muted-foreground sm:inline">
                        {m.binding.model}
                      </span>
                    ) : null}
                  </button>
                )
              })}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 rounded-full px-2.5 text-3xs text-muted-foreground hover:text-foreground"
                onClick={() => onEditMembers()}
              >
                <Settings2 className="size-3" />
                模型配置
              </Button>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-border bg-card/50 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-2xs font-medium text-foreground">
            <FolderOpen className="size-3.5 text-muted-foreground" />
            绑定目标项目工作区（可选）
          </div>
          <div className="flex flex-wrap gap-2">
            <T3Select
              value={projects.some((p) => p.path === workspacePath) ? workspacePath : ''}
              onValueChange={onWorkspacePathChange}
              variant="default"
              searchable
              searchPlaceholder="搜索本地项目..."
              icon={<FolderOpen className="size-3.5" />}
              options={[
                { value: '', label: '不绑定项目', description: '使用独立会话目录' },
                ...projects.map((p) => {
                  const folder = workspaceFolderName(p.path)
                  const baseLabel = p.displayName || p.projectName || folder
                  return {
                    value: p.path,
                    label: baseLabel !== folder ? `${baseLabel} · ${folder}` : baseLabel,
                    description: p.path
                  }
                })
              ]}
              className="min-w-[220px] flex-1"
            />
            <Input
              value={workspacePath}
              onChange={(e) => onWorkspacePathChange(e.target.value)}
              placeholder="或粘贴本机目录路径..."
              className="h-8 min-w-[220px] flex-1 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-3xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium">
              <Sparkles className="size-3" />
              常用协作模板（自动匹配最佳小队）
            </span>
            <span>点击一键填入下方输入框</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {TEAM_QUICK_PROMPTS.map((starter) => (
              <button
                key={starter.code}
                type="button"
                onClick={() => onPickPrompt(starter.prompt, starter.memberIds)}
                className="group flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-foreground/30 hover:bg-accent/35"
              >
                <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
                  <span className="font-mono">
                    {starter.code} · {starter.tag}
                  </span>
                  <ArrowUpRight className="size-3.5 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <div className="text-[13px] font-semibold text-foreground">{starter.label}</div>
                <div className="text-3xs leading-relaxed text-muted-foreground">
                  {starter.detail}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
