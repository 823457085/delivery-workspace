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
  const gridColsClass =
    items.length <= 1
      ? 'grid-cols-1'
      : items.length === 2
        ? 'grid-cols-2'
        : items.length === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : items.length === 4
            ? 'grid-cols-2 lg:grid-cols-4'
            : items.length === 5
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'

  return (
    <div className={cn('grid shrink-0 gap-px border-b border-border bg-border', gridColsClass)}>
      {items.map((item) => {
        const Tag = item.onClick ? 'button' : 'div'
        return (
          <Tag
            key={item.label}
            type={item.onClick ? 'button' : undefined}
            onClick={item.onClick}
            className={cn(
              'flex min-w-0 flex-col gap-0.5 bg-background px-4 py-2.5 text-left transition-colors',
              item.onClick && 'cursor-pointer hover:bg-accent/55'
            )}
          >
            <span className="truncate text-3xs font-medium tracking-wide text-muted-foreground">
              {item.label}
            </span>
            <span className="truncate font-mono text-[16px] font-semibold tabular-nums text-foreground">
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
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-3xs font-medium text-foreground">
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
      <div className="flex min-h-[38px] items-center justify-between gap-2 border-b border-border/80 bg-muted/20 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-xs font-semibold text-foreground/90">{title}</h2>
          {meta ? (
            <span className="shrink-0 font-mono text-3xs text-muted-foreground">{meta}</span>
          ) : null}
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
        className={cn(
          'min-w-0 text-right text-2xs text-foreground',
          mono ? 'break-all font-mono' : 'break-words'
        )}
      >
        {value}
      </span>
    </div>
  )
}
