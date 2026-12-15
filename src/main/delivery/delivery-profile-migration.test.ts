import { describe, expect, it } from 'vitest'
import { getDefaultPersistedState } from '../../shared/orca-profiles/constants'
import { applyDeliveryWorkspaceProfileDefaults } from './delivery-profile-migration'

describe('applyDeliveryWorkspaceProfileDefaults', () => {
  it('defaults fresh profiles to chat surface and stamps migration guards', () => {
    const base = getDefaultPersistedState('/tmp/orca-delivery-test')
    expect(base.settings.agentDefaultSurface).toBe('chat')

    const runtime = { loadNeedsSave: false }
    const migrated = applyDeliveryWorkspaceProfileDefaults(base, runtime)

    expect(runtime.loadNeedsSave).toBe(true)
    expect(migrated.settings.agentDefaultSurface).toBe('chat')
    expect(migrated.settings.deliveryRailDebloatedV1).toBe(true)
    expect(migrated.settings.deliveryChatSurfaceDefaultedV1).toBe(true)
  })

  it('migrates an existing debloated profile from untouched terminal default to chat once', () => {
    const base = getDefaultPersistedState('/tmp/orca-delivery-test')
    const existing = {
      ...base,
      settings: {
        ...base.settings,
        deliveryRailDebloatedV1: true,
        agentDefaultSurface: 'terminal' as const
      }
    }

    const runtime = { loadNeedsSave: false }
    const migrated = applyDeliveryWorkspaceProfileDefaults(existing, runtime)

    expect(runtime.loadNeedsSave).toBe(true)
    expect(migrated.settings.agentDefaultSurface).toBe('chat')
    expect(migrated.settings.deliveryChatSurfaceDefaultedV1).toBe(true)
  })

  it('preserves an explicit user switch back to terminal after migration ran', () => {
    const base = getDefaultPersistedState('/tmp/orca-delivery-test')
    const userChoseTerminal = {
      ...base,
      settings: {
        ...base.settings,
        deliveryRailDebloatedV1: true,
        deliveryChatSurfaceDefaultedV1: true,
        agentDefaultSurface: 'terminal' as const
      }
    }

    const runtime = { loadNeedsSave: false }
    const next = applyDeliveryWorkspaceProfileDefaults(userChoseTerminal, runtime)

    expect(runtime.loadNeedsSave).toBe(false)
    expect(next.settings.agentDefaultSurface).toBe('terminal')
  })

  it('preserves terminal when agentDefaultSurfaceChosen was explicitly recorded', () => {
    const base = getDefaultPersistedState('/tmp/orca-delivery-test')
    const explicitHostChoice = {
      ...base,
      settings: {
        ...base.settings,
        deliveryRailDebloatedV1: true,
        agentDefaultSurfaceChosen: true,
        agentDefaultSurface: 'terminal' as const
      }
    }

    const runtime = { loadNeedsSave: false }
    const next = applyDeliveryWorkspaceProfileDefaults(explicitHostChoice, runtime)

    expect(runtime.loadNeedsSave).toBe(true)
    expect(next.settings.agentDefaultSurface).toBe('terminal')
    expect(next.settings.deliveryChatSurfaceDefaultedV1).toBe(true)
  })
})
