import type {
  DeliveryBackendConfig,
  DeliveryConnectionStatus,
  DeliveryExternalCodexLock,
  DeliveryMobileWebStatus,
  DeliveryMobileWebTunnelConfig,
  DeliveryRequestOptions,
  DeliveryRequestResult,
  DeliverySseEvent,
  DeliverySseStreamName
} from '../../../shared/delivery/delivery-ipc-types'

export type DeliveryApi = {
  getStatus: (forceProbe?: boolean) => Promise<DeliveryConnectionStatus>
  setConfig: (config: DeliveryBackendConfig) => Promise<DeliveryConnectionStatus>
  startBackend: () => Promise<DeliveryConnectionStatus>
  request: <T = unknown>(options: DeliveryRequestOptions) => Promise<DeliveryRequestResult<T>>
  subscribeStream: (stream: DeliverySseStreamName) => Promise<{ ok: boolean }>
  unsubscribeStream: (stream: DeliverySseStreamName) => Promise<{ ok: boolean }>
  onStreamEvent: (listener: (event: DeliverySseEvent) => void) => () => void
  openExternal: (url: string) => Promise<{ ok: boolean }>
  openPath: (targetPath: string) => Promise<{ ok: boolean; error?: string }>
  getMobileWebStatus?: () => Promise<DeliveryMobileWebStatus>
  startMobileWeb?: () => Promise<DeliveryMobileWebStatus>
  stopMobileWeb?: () => Promise<DeliveryMobileWebStatus>
  createMobileWebPairingOffer?: (host?: string) => Promise<DeliveryMobileWebStatus>
  setMobileWebPreferredHost?: (host: string) => Promise<DeliveryMobileWebStatus>
  revokeMobileWebDevice?: (deviceId: string) => Promise<DeliveryMobileWebStatus>
  startMobileWebTunnel?: (
    config?: Partial<DeliveryMobileWebTunnelConfig>
  ) => Promise<DeliveryMobileWebStatus>
  stopMobileWebTunnel?: () => Promise<DeliveryMobileWebStatus>
  getExternalCodexLocks?: (
    forceRefresh?: boolean
  ) => Promise<Record<string, DeliveryExternalCodexLock>>
}
