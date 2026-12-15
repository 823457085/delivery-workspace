import React from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type ScanPreviewData = {
  id: string
  issueCount?: number
  total?: number
  truncated?: boolean
  actions?: {
    issueKey?: string
    action?: string
    kind?: string
    from?: string
    target?: string
    reason?: string
    summary?: string
  }[]
}

export function ScanPreviewModal({
  preview,
  scanning,
  onClose,
  onConfirm
}: {
  preview: ScanPreviewData
  scanning: boolean
  onClose: () => void
  onConfirm: () => void
}): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[80vh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">
            只读巡检预览（共 {preview.issueCount ?? preview.total ?? 0} 项）
          </h3>
          <button
            type="button"
            disabled={scanning}
            onClick={onClose}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto p-4">
          {(preview.actions ?? []).length === 0 ? (
            <p className="py-6 text-center text-2xs text-muted-foreground">
              本次扫描没有需要自动派发或流转的动作。
            </p>
          ) : (
            (preview.actions ?? []).map((act, i) => {
              const badge = act.kind || act.action || ''
              const transitionLabel =
                act.from && act.target ? `${act.from} → ${act.target}` : act.target || ''
              return (
                <div key={`${act.issueKey}-${i}`} className="py-2 text-2xs">
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span className="font-semibold text-foreground">{act.issueKey}</span>
                    {badge ? (
                      <span className="rounded bg-accent px-1.5 py-px text-3xs">{badge}</span>
                    ) : null}
                    {transitionLabel ? (
                      <span className="text-3xs text-muted-foreground">{transitionLabel}</span>
                    ) : null}
                  </div>
                  {act.summary || act.reason ? (
                    <p className="mt-0.5 text-3xs text-muted-foreground">
                      {act.summary || act.reason}
                    </p>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button type="button" variant="outline" size="sm" disabled={scanning} onClick={onClose}>
            关闭
          </Button>
          <Button type="button" size="sm" disabled={scanning} onClick={onConfirm}>
            {scanning ? '执行中...' : '确认执行本次巡检'}
          </Button>
        </div>
      </div>
    </div>
  )
}
