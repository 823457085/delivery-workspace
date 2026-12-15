import React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function SidebarActionTooltip({
  label,
  side = 'top',
  children
}: {
  label: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: React.ReactElement
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={6}
        collisionPadding={8}
        className="px-2 py-1 text-[11px]"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
