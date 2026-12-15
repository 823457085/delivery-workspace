import type {
  DeliveryBackendConfig,
  DeliveryConnectionStatus,
  DeliveryHttpMethod,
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
