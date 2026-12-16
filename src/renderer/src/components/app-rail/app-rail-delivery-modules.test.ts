import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import {
  DELIVERY_RAIL_ITEM_IDS,
  activateDeliveryRailModule,
  resolveActiveDeliveryRailItemId
} from './app-rail-delivery-modules'
import { buildRailDestinationEntries } from './app-rail-destination-items'

afterEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true)
})

describe('app-rail-delivery-modules', () => {
  it('tracks the active module and keeps the delivery group separators', () => {
    const entries = buildRailDestinationEntries({
      shownDestinations: ['delivery'],
      currentDestination: 'delivery',
      activeView: 'delivery',
      deliveryModule: 'deployments',
      t: (_key, fallback) => fallback ?? ''
    })

    expect(entries.map((entry) => entry.itemId)).toEqual(DELIVERY_RAIL_ITEM_IDS)
    expect(entries.find((entry) => entry.active)?.itemId).toBe('delivery:deployments')
    expect(entries[0]?.separatorBefore).toBe(true)
    expect(entries[2]?.separatorBefore).toBe(true)
    expect(entries[6]?.separatorBefore).toBe(true)
  })

  it('resolves active rail item only on delivery view and switches module on click', () => {
    expect(resolveActiveDeliveryRailItemId('terminal', 'projects')).toBeNull()
    expect(resolveActiveDeliveryRailItemId('delivery', 'projects')).toBe('delivery:projects')
    expect(resolveActiveDeliveryRailItemId('delivery', 'team-chat')).toBe('delivery:today')

    useAppStore.setState({ activeView: 'terminal', deliveryModule: 'today' })
    activateDeliveryRailModule('interfaces')
    expect(useAppStore.getState().activeView).toBe('delivery')
    expect(useAppStore.getState().deliveryModule).toBe('interfaces')
  })
})
