import React from 'react'
import { DeliveryEmpty, DeliverySectionCard } from '../../components/DeliveryPrimitives'
import type { ApiOperationDetail } from './InterfaceDebuggerPane'

export function InterfaceContractCard({
  loading,
  detail
}: {
  loading: boolean
  detail: ApiOperationDetail | null
}): React.JSX.Element | null {
  if (loading) {
    return <DeliveryEmpty loading title="加载 OpenAPI 参数与 Schema..." />
  }
  if (!detail) {
    return null
  }
  return (
    <DeliverySectionCard title="OpenAPI 契约参数" meta={`${detail.parameters?.length ?? 0} 个参数`}>
      <div className="space-y-2 p-3 text-2xs">
        {detail.parameters && detail.parameters.length > 0 ? (
          <div className="divide-y divide-border/60 rounded border border-border/70">
            {detail.parameters.map((p, i) => (
              <div key={`${p.name}-${i}`} className="flex items-center gap-2 px-3 py-1.5">
                <span className="shrink-0 font-mono font-medium text-foreground">{p.name}</span>
                <span className="shrink-0 rounded bg-muted px-1 py-px font-mono text-[10px] text-muted-foreground">
                  {p.in}
                </span>
                {p.required ? (
                  <span className="shrink-0 text-3xs text-red-600 dark:text-red-400">必填</span>
                ) : null}
                <span className="min-w-0 truncate text-3xs text-muted-foreground">
                  {p.description || ''}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-3xs text-muted-foreground">无 Query / Path / Header 参数</p>
        )}
        {detail.requestBody ? (
          <details className="rounded border border-border/70 p-2">
            <summary className="cursor-pointer text-3xs font-medium text-muted-foreground">
              查看 RequestBody Schema
            </summary>
            <pre className="scrollbar-sleek mt-2 max-h-[200px] overflow-auto font-mono text-3xs text-foreground">
              {JSON.stringify(detail.requestBody, null, 2)}
            </pre>
          </details>
        ) : null}
      </div>
    </DeliverySectionCard>
  )
}
