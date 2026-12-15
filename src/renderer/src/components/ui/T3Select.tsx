import React, { useEffect, useMemo, useRef, useState } from 'react'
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
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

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

  const clampedActiveIndex =
    activeIndex >= 0 && activeIndex < filtered.length && !filtered[activeIndex]?.disabled
      ? activeIndex
      : -1

  useEffect(() => {
    if (!open || clampedActiveIndex < 0) {
      return
    }
    const target = listRef.current?.querySelector<HTMLElement>(
      `[data-t3-option-index="${clampedActiveIndex}"]`
    )
    target?.scrollIntoView({ block: 'nearest' })
  }, [clampedActiveIndex, open])

  const findNextEnabledIndex = (from: number, step: 1 | -1): number => {
    if (filtered.length === 0) {
      return -1
    }
    for (let offset = 1; offset <= filtered.length; offset += 1) {
      const idx =
        from < 0
          ? step === 1
            ? offset - 1
            : filtered.length - offset
          : (from + step * offset + filtered.length) % filtered.length
      if (!filtered[idx]?.disabled) {
        return idx
      }
    }
    return -1
  }

  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setQuery('')
      setActiveIndex(-1)
    } else {
      setActiveIndex(-1)
      if (showSearch) {
        requestAnimationFrame(() => inputRef.current?.focus())
      }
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
      setActiveIndex(findNextEnabledIndex(clampedActiveIndex, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(findNextEnabledIndex(clampedActiveIndex, -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item =
        (clampedActiveIndex >= 0 ? filtered[clampedActiveIndex] : undefined) ??
        filtered.find((opt) => !opt.disabled)
      if (item) {
        pickOption(item)
      }
    }
  }

  const triggerVariantClass =
    variant === 'default'
      ? 'h-8 rounded-md border border-input bg-transparent px-2.5 text-xs text-foreground shadow-xs hover:border-foreground/25 hover:bg-accent/35 dark:bg-input/30 dark:hover:bg-input/45'
      : variant === 'ghost'
        ? 'h-7 rounded-md border border-transparent bg-transparent px-2 text-2xs text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        : 'h-7 rounded-md border border-input/80 bg-transparent px-2 text-2xs text-foreground/90 hover:border-foreground/25 hover:bg-accent/40 dark:bg-input/25 dark:hover:bg-input/40'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          data-slot="t3-select-trigger"
          className={cn(
            'inline-flex min-w-0 cursor-pointer select-none items-center justify-between gap-1.5 outline-none transition-[color,background-color,border-color,box-shadow] disabled:pointer-events-none disabled:opacity-50',
            'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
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
            <span
              className={cn(
                'min-w-0 truncate',
                selected
                  ? variant === 'ghost'
                    ? 'font-medium text-foreground/90'
                    : 'font-medium'
                  : 'font-normal text-muted-foreground'
              )}
            >
              {selected?.label ?? placeholder}
            </span>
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
        collisionPadding={8}
        wheelScroll
        onEscapeKeyDown={(event) => {
          if (query) {
            event.preventDefault()
            setQuery('')
            setActiveIndex(-1)
          }
        }}
        className={cn(
          'z-[140] w-[max(var(--radix-popover-trigger-width),160px)] max-w-[calc(100vw-1rem)] p-0',
          contentClassName
        )}
      >
        {showSearch ? (
          <div className="flex items-center gap-2 border-b border-border/70 px-2.5 py-2">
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
              className="min-w-0 flex-1 bg-transparent text-xs text-popover-foreground outline-none placeholder:text-muted-foreground/65"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setActiveIndex(-1)
                }}
                className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-black/5 hover:text-popover-foreground dark:hover:bg-white/10"
                aria-label="清空"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div
          ref={listRef}
          onMouseLeave={() => setActiveIndex(-1)}
          className={cn(
            'scrollbar-sleek flex flex-col gap-0.5 overflow-y-auto overscroll-contain scroll-py-1.5 p-1.5',
            showSearch
              ? 'max-h-[min(280px,calc(var(--radix-popover-content-available-height,340px)-48px))]'
              : 'max-h-[min(280px,calc(var(--radix-popover-content-available-height,340px)-16px))]'
          )}
        >
          {filtered.length === 0 ? (
            <div className="px-2.5 py-5 text-center text-2xs text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value
              const isActive = idx === clampedActiveIndex
              return (
                <button
                  key={`${opt.value}::${idx}`}
                  type="button"
                  data-t3-option-index={idx}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) {
                      setActiveIndex(idx)
                    }
                  }}
                  onClick={() => pickOption(opt)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-45',
                    isSelected
                      ? 'bg-black/[0.08] font-medium text-popover-foreground dark:bg-white/[0.11]'
                      : isActive
                        ? 'bg-black/[0.05] text-popover-foreground dark:bg-white/[0.07]'
                        : 'text-popover-foreground/90 hover:bg-black/[0.05] hover:text-popover-foreground dark:hover:bg-white/[0.07]'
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
                      <div className="mt-0.5 truncate font-mono text-[10.5px] leading-tight text-muted-foreground">
                        {opt.description}
                      </div>
                    ) : null}
                  </div>
                  {opt.badge !== undefined ? (
                    <span className="shrink-0 rounded bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground tabular-nums">
                      {opt.badge}
                    </span>
                  ) : null}
                  <Check
                    className={cn(
                      'size-3.5 shrink-0 text-popover-foreground transition-opacity',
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
