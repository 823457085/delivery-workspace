import React, { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'

export type T3SelectOption = {
  value: string
  label: string
  description?: string
  badge?: string | number
  icon?: React.ReactNode
  disabled?: boolean
}

export function T3Select({
  value,
  options,
  onValueChange,
  placeholder = '请选择...',
  searchPlaceholder = '搜索选项...',
  ariaLabel,
  icon,
  variant = 'compact',
  searchable,
  disabled = false,
  align = 'start',
  className,
  contentClassName,
  emptyText = '无匹配项'
}: {
  value: string
  options: readonly T3SelectOption[]
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  ariaLabel?: string
  icon?: React.ReactNode
  variant?: 'default' | 'compact' | 'ghost'
  searchable?: boolean
  disabled?: boolean
  align?: 'start' | 'center' | 'end'
  className?: string
  contentClassName?: string
  emptyText?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const showSearch = searchable ?? options.length > 8
  const selected = useMemo(() => options.find((opt) => opt.value === value), [options, value])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) {
      return options
    }
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(term) ||
        (opt.description || '').toLowerCase().includes(term) ||
        opt.value.toLowerCase().includes(term)
    )
  }, [options, query])

  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setQuery('')
      setActiveIndex(0)
    } else if (showSearch) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  const pickOption = (opt: T3SelectOption): void => {
    if (opt.disabled) {
      return
    }
    onValueChange(opt.value)
    handleOpenChange(false)
  }

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      )
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = filtered[activeIndex] ?? filtered[0]
      if (item) {
        pickOption(item)
      }
    } else if (event.key === 'Escape' && query) {
      event.stopPropagation()
      setQuery('')
    }
  }

  const triggerVariantClass =
    variant === 'default'
      ? 'h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground shadow-2xs hover:border-foreground/25 hover:bg-accent/40'
      : variant === 'ghost'
        ? 'h-7 rounded-md border border-transparent bg-transparent px-2 text-[11.5px] text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        : 'h-7 rounded-md border border-border/60 bg-foreground/[0.03] px-2 text-[11.5px] text-foreground/90 hover:border-border hover:bg-foreground/[0.06]'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          data-slot="t3-select-trigger"
          className={cn(
            'inline-flex min-w-0 cursor-pointer select-none items-center justify-between gap-1.5 outline-none transition-colors disabled:pointer-events-none disabled:opacity-50',
            'focus-visible:border-foreground/35 focus-visible:ring-2 focus-visible:ring-ring/30',
            triggerVariantClass,
            className
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            {selected?.icon || icon ? (
              <span className="flex shrink-0 items-center text-muted-foreground">
                {selected?.icon ?? icon}
              </span>
            ) : null}
            <span className="min-w-0 truncate font-medium">{selected?.label ?? placeholder}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {selected?.badge !== undefined ? (
              <span className="rounded bg-foreground/[0.07] px-1 py-px font-mono text-[10px] leading-tight text-muted-foreground tabular-nums">
                {selected.badge}
              </span>
            ) : null}
            <ChevronDown
              className={cn(
                'size-3.5 shrink-0 text-muted-foreground/75 transition-transform duration-150',
                open && 'rotate-180'
              )}
            />
          </span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        tone="menu"
        align={align}
        sideOffset={4}
        className={cn(
          'z-[140] min-w-[var(--radix-popover-trigger-width)] max-w-[340px] p-0',
          contentClassName
        )}
      >
        {showSearch ? (
          <div className="flex items-center gap-1.5 border-b border-border/60 px-2.5 py-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground/70" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-xs text-popover-foreground outline-none placeholder:text-muted-foreground/60"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="rounded p-0.5 text-muted-foreground hover:text-popover-foreground"
                aria-label="清空"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="scrollbar-sleek max-h-[280px] overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-2xs text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value
              const isActive = showSearch && idx === activeIndex
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => pickOption(opt)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-45',
                    isSelected
                      ? 'bg-accent/90 font-medium text-accent-foreground'
                      : isActive
                        ? 'bg-accent/60 text-accent-foreground'
                        : 'text-popover-foreground/90 hover:bg-accent/60 hover:text-accent-foreground'
                  )}
                >
                  {opt.icon ? (
                    <span className="flex shrink-0 items-center text-muted-foreground">
                      {opt.icon}
                    </span>
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="truncate leading-snug">{opt.label}</div>
                    {opt.description ? (
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {opt.description}
                      </div>
                    ) : null}
                  </div>
                  {opt.badge !== undefined ? (
                    <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                      {opt.badge}
                    </span>
                  ) : null}
                  <Check
                    className={cn(
                      'size-3.5 shrink-0 text-foreground transition-opacity',
                      isSelected ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                </button>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
