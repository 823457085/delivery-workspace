import {
  DELIVERY_MODULES,
  type DeliveryModuleMeta
} from '@/components/delivery/lib/delivery-modules'
import { useAppStore } from '@/store/index'
import type { DeliveryModuleId } from '../../../../shared/delivery/delivery-ipc-types'
import type { TopLevelView } from '../../../../shared/ui-chrome/ui-chrome-types'
import { navigateFromRail } from './app-rail-navigation'

export const DELIVERY_RAIL_ITEM_IDS = [
  'delivery:today',
  'delivery:tasks-hub',
  'delivery:projects',
  'delivery:deployments',
  'delivery:interfaces',
  'delivery:ops-knowledge',
  'delivery:delivery-settings',
  'delivery:personal-agent'
] as const

export type DeliveryRailItemId = (typeof DELIVERY_RAIL_ITEM_IDS)[number]

export type DeliveryRailModuleEntry = {
  itemId: DeliveryRailItemId
  moduleId: DeliveryModuleId
  meta: DeliveryModuleMeta
  separatorBefore?: boolean
}

const RAIL_MODULE_ORDER: readonly DeliveryModuleId[] = [
  'today',
  'tasks-hub',
  'projects',
  'deployments',
  'interfaces',
  'ops-knowledge',
  'delivery-settings',
  'personal-agent'
]

export const DELIVERY_RAIL_MODULES: readonly DeliveryRailModuleEntry[] = RAIL_MODULE_ORDER.flatMap(
  (moduleId): DeliveryRailModuleEntry[] => {
    const meta = DELIVERY_MODULES.find((item) => item.id === moduleId)
    if (!meta) {
      return []
    }
    return [
      {
        itemId: `delivery:${moduleId}` as DeliveryRailItemId,
        moduleId,
        meta,
        ...(moduleId === 'projects' || moduleId === 'delivery-settings'
          ? { separatorBefore: true }
          : {})
      }
    ]
  }
)

export function resolveActiveDeliveryRailItemId(
  activeView: TopLevelView,
  deliveryModule: DeliveryModuleId
): DeliveryRailItemId | null {
  if (activeView !== 'delivery') {
    return null
  }
  const match = DELIVERY_RAIL_MODULES.find((entry) => entry.moduleId === deliveryModule)
  return match?.itemId ?? 'delivery:today'
}

export function activateDeliveryRailModule(moduleId: DeliveryModuleId): void {
  navigateFromRail(() => {
    const state = useAppStore.getState()
    if (state.activeView === 'settings') {
      state.closeSettingsPage()
    }
    state.openDeliveryPage(moduleId)
  })
}
