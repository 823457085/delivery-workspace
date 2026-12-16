import type { DeliveryModuleId } from '../../../../../shared/delivery/delivery-ipc-types'

type MobileDeliveryWindow = Window & {
  __DELIVERY_MOBILE_WEB__?: boolean
}

type MobileDeliveryNavigator = {
  navigateModule: (moduleId: DeliveryModuleId) => void
  openTeamChat: (options?: { roomId?: string; createNew?: boolean; workspacePath?: string }) => void
}

let activeNavigator: MobileDeliveryNavigator | null = null

export function markDeliveryMobileWebClient(): void {
  if (typeof window !== 'undefined') {
    ;(window as MobileDeliveryWindow).__DELIVERY_MOBILE_WEB__ = true
  }
}

export function isDeliveryMobileWebClient(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as MobileDeliveryWindow).__DELIVERY_MOBILE_WEB__)
  )
}

export function registerMobileDeliveryNavigator(navigator: MobileDeliveryNavigator | null): void {
  activeNavigator = navigator
}

export function getMobileDeliveryNavigator(): MobileDeliveryNavigator | null {
  return activeNavigator
}
