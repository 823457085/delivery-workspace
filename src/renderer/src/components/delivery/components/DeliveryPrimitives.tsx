import React from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'

export function DeliveryViewHeader({
  title,
  subtitle,
  badge,
  actions,
  onRefresh,
  refreshing
}: {
  title: string
  subtitle?: string
  badge?: React.ReactNode
  actions?: React.ReactNode
  onRefresh?: () => void
  refreshing?: boolean
}): React.JSX.Element {
  return (
    <header className="flex min-h-[52px] shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-5 py-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-[14px] font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle ? <p className="truncate text-2xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {actions}
        {onRefresh ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-2xs text-muted-foreground hover:text-foreground"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
            刷新
          </Button>
        ) : null}
      </div>
    </header>
  )
}

export function DeliveryMetricStrip({
  items
}: {
  items: { label: string; value: React.ReactNode; hint?: string; onClick?: () => void }[]
}): React.JSX.Element {
  return (
    <div className="grid shrink-0 grid-cols-2 divide-x divide-border border-b border-border bg-background sm:grid-cols-4 lg:grid-cols-6">
      {items.map((item) => {
        const Tag = item.onClick ? 'button' : 'div'
        return (
          <Tag
            key={item.label}
            type={item.onClick ? 'button' : undefined}
            onClick={item.onClick}
            className={cn(
              'flex flex-col gap-0.5 px-4 py-2.5 text-left transition-colors',
              item.onClick && 'hover:bg-accent/60'
            )}
          >
            <span className="text-3xs font-medium uppercase tracking-wider text-muted-foreground">
              {item.label}
            </span>
            <span className="font-mono text-[16px] font-semibold tabular-nums text-foreground">
              {item.value}
            </span>
            {item.hint ? (
              <span className="truncate text-3xs text-muted-foreground">{item.hint}</span>
            ) : null}
          </Tag>
        )
      })}
    </div>
  )
}

export function DeliveryStatusPill({
  label,
  tone = 'neutral'
}: {
  label: string
  tone?: 'neutral' | 'active' | 'success' | 'warning' | 'danger'
}): React.JSX.Element {
  const dotClass =
    tone === 'success'
      ? 'bg-emerald-500'
      : tone === 'active'
        ? 'bg-sky-500'
        : tone === 'warning'
          ? 'bg-amber-500'
          : tone === 'danger'
            ? 'bg-destructive'
            : 'bg-muted-foreground/60'

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-0.5 text-3xs font-medium text-foreground">
      <span className={cn('size-1.5 shrink-0 rounded-full', dotClass)} />
      <span className="truncate">{label}</span>
    </span>
  )
}

export function DeliveryEmpty({
  title,
  description,
  action,
  loading
}: {
  title: string
  description?: string
  action?: React.ReactNode
  loading?: boolean
}): React.JSX.Element {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      {description ? (
        <p className="max-w-md text-2xs text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-2 flex items-center gap-2">{action}</div> : null}
    </div>
  )
}

export function DeliverySectionCard({
  title,
  meta,
  actions,
  children,
  className
}: {
  title: string
  meta?: string
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <section
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border bg-card',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </h2>
          {meta ? <span className="font-mono text-3xs text-muted-foreground">{meta}</span> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}

export function DeliveryKeyValueRow({
  label,
  value,
  mono
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}): React.JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 px-3.5 py-2 last:border-b-0">
      <span className="shrink-0 text-2xs text-muted-foreground">{label}</span>
      <span
        className={cn('min-w-0 text-right text-2xs text-foreground break-all', mono && 'font-mono')}
      >
        {value}
      </span>
    </div>
  )
}
