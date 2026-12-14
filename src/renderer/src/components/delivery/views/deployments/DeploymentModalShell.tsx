import React from 'react'
import { X } from 'lucide-react'

export function DeploymentModalShell({
  title,
  onClose,
  busy,
  footer,
  children
}: {
  title: string
  onClose: () => void
  busy?: boolean
  footer: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-[600px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {children}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          {footer}
        </div>
      </div>
    </div>
  )
}
