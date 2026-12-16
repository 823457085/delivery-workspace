import type {
  DeliveryBackendConfig,
  DeliveryConnectionStatus,
  DeliveryExternalCodexLock,
  DeliveryHttpMethod,
  DeliveryMobileWebStatus,
  DeliveryMobileWebTunnelConfig,
  DeliveryRequestResult,
  DeliverySseEvent,
  DeliverySseStreamName
} from '../../../../../shared/delivery/delivery-ipc-types'

function getBridge() {
  return typeof window !== 'undefined' ? window.api?.delivery : undefined
}

export async function getDeliveryStatus(forceProbe = true): Promise<DeliveryConnectionStatus> {
  const bridge = getBridge()
  if (!bridge) {
    return {
      connected: false,
      mode: 'embedded',
      baseUrl: '',
      port: null,
      app: null,
      source: null,
      managedByApp: false,
      starting: false,
      workspaceDir: '',
      dataDir: '',
      lastCheckedAt: new Date().toISOString(),
      error: '当前运行环境不支持桌面端 Delivery IPC 桥接'
    }
  }
  return bridge.getStatus(forceProbe)
}

export async function setDeliveryConfig(
  config: DeliveryBackendConfig
): Promise<DeliveryConnectionStatus> {
  const bridge = getBridge()
  if (!bridge) {
    throw new Error('Delivery IPC 桥接不可用')
  }
  return bridge.setConfig(config)
}

export async function startDeliveryBackend(): Promise<DeliveryConnectionStatus> {
  const bridge = getBridge()
  if (!bridge) {
    throw new Error('Delivery IPC 桥接不可用')
  }
  return bridge.startBackend()
}

export async function deliveryRequest<T = unknown>(
  path: string,
  options?: {
    method?: DeliveryHttpMethod
    body?: unknown
    confirmed?: boolean
    timeoutMs?: number
  }
): Promise<DeliveryRequestResult<T>> {
  const bridge = getBridge()
  if (!bridge) {
    return {
      ok: false,
      status: 0,
      data: null as T,
      headers: {},
      error: 'Delivery IPC 桥接不可用'
    }
  }
  return bridge.request<T>({
    path,
    method: options?.method ?? 'GET',
    body: options?.body,
    confirmed: options?.confirmed,
    timeoutMs: options?.timeoutMs
  })
}

export async function deliveryGet<T = unknown>(path: string, timeoutMs?: number): Promise<T> {
  const res = await deliveryRequest<T>(path, { method: 'GET', timeoutMs })
  if (!res.ok) {
    throw new Error(res.error || `请求失败 (${res.status})`)
  }
  return res.data
}

export async function deliveryMutate<T = unknown>(
  path: string,
  options?: {
    method?: Exclude<DeliveryHttpMethod, 'GET'>
    body?: unknown
    confirmed?: boolean
    timeoutMs?: number
  }
): Promise<T> {
  const res = await deliveryRequest<T>(path, {
    method: options?.method ?? 'POST',
    body: options?.body,
    confirmed: options?.confirmed ?? true,
    timeoutMs: options?.timeoutMs
  })
  if (!res.ok) {
    throw new Error(res.error || `操作失败 (${res.status})`)
  }
  return res.data
}

const streamListenerCounts = new Map<DeliverySseStreamName, number>()

export function subscribeDeliveryStream(
  stream: DeliverySseStreamName,
  onEvent: (event: DeliverySseEvent) => void
): () => void {
  const bridge = getBridge()
  if (!bridge) {
    return () => {}
  }
  let closed = false
  const off = bridge.onStreamEvent((evt) => {
    if (evt.stream === stream) {
      onEvent(evt)
    }
  })
  const prevCount = streamListenerCounts.get(stream) ?? 0
  streamListenerCounts.set(stream, prevCount + 1)
  if (prevCount === 0) {
    void bridge.subscribeStream(stream).catch(() => {})
  }
  return () => {
    if (closed) {
      return
    }
    closed = true
    off()
    const currentCount = streamListenerCounts.get(stream) ?? 0
    if (currentCount <= 1) {
      streamListenerCounts.delete(stream)
      void bridge.unsubscribeStream(stream).catch(() => {})
    } else {
      streamListenerCounts.set(stream, currentCount - 1)
    }
  }
}

export async function openDeliveryExternalUrl(url: string): Promise<void> {
  const bridge = getBridge()
  if (bridge) {
    await bridge.openExternal(url)
    return
  }
  if (window.api?.shell?.openUrl) {
    await window.api.shell.openUrl(url)
  }
}

export async function openDeliveryLocalPath(targetPath: string): Promise<void> {
  const bridge = getBridge()
  if (bridge) {
    await bridge.openPath(targetPath)
    return
  }
  if (window.api?.shell?.openInFileManager) {
    await window.api.shell.openInFileManager(targetPath, 'local')
  }
}

export async function getDeliveryMobileWebStatus(): Promise<DeliveryMobileWebStatus | null> {
  const fn = getBridge()?.getMobileWebStatus
  return fn ? fn() : null
}

export async function startDeliveryMobileWeb(): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.startMobileWeb
  if (!fn) {
    throw new Error('当前环境不支持启动手机端交付台')
  }
  return fn()
}

export async function stopDeliveryMobileWeb(): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.stopMobileWeb
  if (!fn) {
    throw new Error('当前环境不支持停止手机端交付台')
  }
  return fn()
}

export async function createDeliveryMobileWebPairingOffer(
  host?: string
): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.createMobileWebPairingOffer
  if (!fn) {
    throw new Error('当前环境不支持生成配对二维码')
  }
  return fn(host)
}

export async function setDeliveryMobileWebPreferredHost(
  host: string
): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.setMobileWebPreferredHost
  if (!fn) {
    throw new Error('当前环境不支持修改访问地址')
  }
  return fn(host)
}

export async function revokeDeliveryMobileWebDevice(
  deviceId: string
): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.revokeMobileWebDevice
  if (!fn) {
    throw new Error('当前环境不支持移除已配对设备')
  }
  return fn(deviceId)
}

export async function startDeliveryMobileWebTunnel(
  config?: Partial<DeliveryMobileWebTunnelConfig>
): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.startMobileWebTunnel
  if (!fn) {
    throw new Error('当前环境不支持启动 SSH 反向隧道')
  }
  return fn(config)
}

export async function stopDeliveryMobileWebTunnel(): Promise<DeliveryMobileWebStatus> {
  const fn = getBridge()?.stopMobileWebTunnel
  if (!fn) {
    throw new Error('当前环境不支持停止 SSH 反向隧道')
  }
  return fn()
}

export async function getExternalCodexWriterLocks(
  forceRefresh = false
): Promise<Record<string, DeliveryExternalCodexLock>> {
  const fn = getBridge()?.getExternalCodexLocks
  return fn ? fn(forceRefresh) : {}
}
