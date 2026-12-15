import React from 'react'
import { Blocks, BookOpen, CalendarClock, Files, LayoutGrid, List, Smartphone } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import type { DeliveryModuleId } from '../../../../shared/delivery/delivery-ipc-types'
import type { TopLevelView } from '../../../../shared/ui-chrome/ui-chrome-types'
import { activateRailDestination, type AppRailDestinationId } from './app-rail-destinations'
import {
  DELIVERY_RAIL_MODULES,
  activateDeliveryRailModule,
  resolveActiveDeliveryRailItemId
} from './app-rail-delivery-modules'
import type { AppRailItemId } from './AppRailButton'

export type RailDestinationEntry = {
  itemId: AppRailItemId
  label: string
  icon: (size: number, strokeWidth?: number) => React.ReactNode
  active: boolean
  ownsFocusOnOpen?: boolean
  separatorBefore?: boolean
  onSelect: () => void
}

export function railDestinationLabel(id: AppRailDestinationId, t: Translate): string {
  switch (id) {
    case 'delivery':
      return t('appRail.delivery', '交付工作台')
    case 'tasks':
      return t('auto.components.sidebar.SidebarNav.fee535205b', 'Tasks')
    case 'automations':
      return t('auto.components.sidebar.SidebarNav.f323383e9a', 'Automations')
    case 'artifacts':
      return t('auto.components.sidebar.SidebarNav.artifacts', 'Artifacts')
    case 'skills':
      return t('auto.components.sidebar.SidebarNav.skills', 'Skills')
    case 'plugins':
      return t('auto.components.settings.PluginsSettingsSection.title', 'Plugins')
    case 'mobile':
      return t('auto.components.sidebar.SidebarNav.1b5c41caee', 'Orca Mobile')
  }
}

export function railDestinationIcon(
  id: AppRailDestinationId,
  size: number,
  strokeWidth?: number,
  className?: string
): React.ReactNode {
  const props = { size, strokeWidth, className, 'aria-hidden': true }
  switch (id) {
    case 'delivery':
      return <LayoutGrid {...props} />
    case 'tasks':
      return <List {...props} />
    case 'automations':
      return <CalendarClock {...props} />
    case 'artifacts':
      return <Files {...props} />
    case 'skills':
      return <BookOpen {...props} />
    case 'plugins':
      return <Blocks {...props} />
    case 'mobile':
      return <Smartphone {...props} />
  }
}

export function buildRailDestinationEntries({
  shownDestinations,
  currentDestination,
  activeView,
  deliveryModule,
  t
}: {
  shownDestinations: readonly AppRailDestinationId[]
  currentDestination: AppRailDestinationId | null
  activeView: TopLevelView
  deliveryModule: DeliveryModuleId
  t: Translate
}): RailDestinationEntry[] {
  const activeDeliveryRailItemId = resolveActiveDeliveryRailItemId(activeView, deliveryModule)
  return shownDestinations.flatMap((id): RailDestinationEntry[] => {
    if (id === 'delivery') {
      return DELIVERY_RAIL_MODULES.map((entry, idx): RailDestinationEntry => {
        const Icon = entry.meta.icon
        return {
          itemId: entry.itemId,
          label: entry.meta.shortLabel,
          icon: (size: number, strokeWidth?: number) => (
            <Icon size={size} strokeWidth={strokeWidth} aria-hidden />
          ),
          active: activeDeliveryRailItemId === entry.itemId,
          separatorBefore: idx === 0 || entry.separatorBefore,
          onSelect: () => activateDeliveryRailModule(entry.moduleId)
        }
      })
    }
    return [
      {
        itemId: id,
        label: railDestinationLabel(id, t),
        icon: (size: number, strokeWidth?: number) => railDestinationIcon(id, size, strokeWidth),
        active: id === currentDestination,
        ownsFocusOnOpen: id === 'automations',
        onSelect: () => activateRailDestination(id)
      }
    ]
  })
}
