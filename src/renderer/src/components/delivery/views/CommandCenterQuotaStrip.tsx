import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Gauge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { deliveryGet } from '../lib/delivery-client'
import { DeliverySectionCard } from '../components/DeliveryPrimitives'
import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

type UsageSnapshot = {
  codexUsage?: {
    available?: boolean
    planType?: string
    message?: string
    primary?: { remainingPercent?: number; resetsAt?: number }
  }
  cursorUsage?: {
    available?: boolean
    planType?: string
    message?: string
    primary?: { remainingPercent?: number; resetsAt?: number }
  }
  claudeUsage?: {
    available?: boolean
    message?: string
    primary?: { remainingPercent?: number }
  }
  antigravityUsage?: {
    available?: boolean
    groups?: {
      name: string
      buckets: {
        id: string
        name: string
        disabled?: boolean
        remainingPercent?: number
        description?: string
      }[]
    }[]
  }
  runtimes?: { provider: string; label: string }[]
}

function formatReset(epochSec?: number): string {
  if (!epochSec) {
    return ''
  }
  const ms = epochSec > 1e12 ? epochSec : epochSec * 1000
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return `重置 ${date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
}

export function CommandCenterQuotaStrip({
  liveTick,
  onNavigate
}: {
  liveTick: number
  onNavigate: (module: DeliveryModuleId) => void
}): React.JSX.Element {
  const [usage, setUsage] = useState<UsageSnapshot>({})

  useEffect(() => {
    let active = true
    void deliveryGet<UsageSnapshot>('/api/agent-runtimes/status')
      .then((res) => {
        if (active) {
          setUsage(res)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [liveTick])

  const antigravityCards = usage.antigravityUsage?.available
    ? (usage.antigravityUsage.groups ?? []).slice(0, 2).flatMap((group) => {
        const enabledBuckets = (group.buckets ?? []).filter((b) => !b.disabled)
        const candidates = enabledBuckets.length > 0 ? enabledBuckets : (group.buckets ?? [])
        const tightest = [...candidates].sort(
          (a, b) => (a.remainingPercent ?? 101) - (b.remainingPercent ?? 101)
        )[0]
        if (!tightest) {
          return []
        }
        return [
          {
            id: `antigravity:${group.name}:${tightest.id}`,
            name: `Antigravity · ${group.name}`,
            remaining: tightest.remainingPercent ?? null,
            meta: tightest.description || '实时可用'
          }
        ]
      })
    : []

  const cards: { id: string; name: string; remaining: number | null; meta: string }[] = [
    {
      id: 'codex',
      name: `Codex${usage.codexUsage?.planType ? ` (${usage.codexUsage.planType})` : ''}`,
      remaining: usage.codexUsage?.primary?.remainingPercent ?? null,
      meta: usage.codexUsage?.available
        ? formatReset(usage.codexUsage.primary?.resetsAt) || '已连接'
        : usage.codexUsage?.message || '检测中...'
    },
    {
      id: 'cursor',
      name: `Cursor${usage.cursorUsage?.planType ? ` (${usage.cursorUsage.planType})` : ''}`,
      remaining: usage.cursorUsage?.primary?.remainingPercent ?? null,
      meta: usage.cursorUsage?.available
        ? formatReset(usage.cursorUsage.primary?.resetsAt) || '已连接'
        : usage.cursorUsage?.message || '检测中...'
    },
    {
      id: 'claude',
      name: 'Claude Code',
      remaining: usage.claudeUsage?.primary?.remainingPercent ?? null,
      meta: usage.claudeUsage?.available ? '已连接' : usage.claudeUsage?.message || '额度未知'
    },
    ...antigravityCards
  ]

  return (
    <DeliverySectionCard
      title="本机 AI 模型真实剩余额度"
      meta={`${usage.runtimes?.length ?? 0} 个执行器`}
      actions={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 gap-1 px-2 text-3xs"
          onClick={() => onNavigate('team-chat')}
        >
          <Gauge className="size-3" />
          团队调度
          <ArrowUpRight className="size-3" />
        </Button>
      }
    >
      <div
        className={
          cards.length <= 3
            ? 'grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-3'
            : cards.length === 4
              ? 'grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-2 lg:grid-cols-5'
        }
      >
        {cards.map((card) => (
          <div
            key={card.id}
            className="flex flex-col gap-1.5 rounded-md border border-border/80 bg-background px-3 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-2xs font-medium text-foreground">{card.name}</span>
              <span className="shrink-0 font-mono text-2xs font-semibold tabular-nums text-foreground">
                {card.remaining !== null ? `${Math.round(card.remaining)}%` : '—'}
              </span>
            </div>
            <Progress value={card.remaining ?? 0} className="h-1.5" />
            <span className="truncate font-mono text-3xs text-muted-foreground">{card.meta}</span>
          </div>
        ))}
      </div>
    </DeliverySectionCard>
  )
}
