import React from 'react'
import { ExternalLink } from 'lucide-react'
import { openDeliveryExternalUrl } from '../../lib/delivery-client'
import { DeliveryKeyValueRow, DeliverySectionCard } from '../../components/DeliveryPrimitives'

export function RequirementMetaCard({
  workspacePath,
  headSha,
  input
}: {
  workspacePath?: string
  headSha?: string
  input?: {
    repository?: string
    branch?: string
    startDate?: string
    endDate?: string
    prdUrl?: string
    requirement?: string
  }
}): React.JSX.Element {
  return (
    <>
      <DeliverySectionCard title="执行上下文与隔离边界">
        <DeliveryKeyValueRow label="工作区目录" value={workspacePath || '未分配'} mono />
        <DeliveryKeyValueRow label="目标仓库" value={input?.repository || '—'} mono />
        <DeliveryKeyValueRow
          label="分支 / Head SHA"
          value={`${input?.branch || '—'} · ${headSha?.slice(0, 10) || '—'}`}
          mono
        />
        <DeliveryKeyValueRow
          label="计划排期"
          value={
            input?.startDate || input?.endDate
              ? `${input?.startDate || '?'} → ${input?.endDate || '?'}`
              : '未设置'
          }
          mono
        />
        {input?.prdUrl ? (
          <DeliveryKeyValueRow
            label="PRD 链接"
            value={
              <button
                type="button"
                className="inline-flex items-center gap-1 underline hover:text-foreground"
                onClick={() => void openDeliveryExternalUrl(input.prdUrl!)}
              >
                打开文档
                <ExternalLink className="size-3" />
              </button>
            }
          />
        ) : null}
      </DeliverySectionCard>

      {input?.requirement ? (
        <DeliverySectionCard title="需求原文">
          <pre className="whitespace-pre-wrap p-3.5 font-sans text-2xs leading-relaxed text-foreground">
            {input.requirement}
          </pre>
        </DeliverySectionCard>
      ) : null}
    </>
  )
}
