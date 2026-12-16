import { toast } from 'sonner'
import type { DeliveryApi } from '../../../preload/api/delivery/delivery-api'
import type {
  DeliveryConnectionStatus,
  DeliveryMobileWebDevice,
  DeliveryRequestOptions,
  DeliveryRequestResult,
  DeliverySseEvent,
  DeliverySseStreamName
} from '../../../shared/delivery/delivery-ipc-types'
import { markDeliveryMobileWebClient } from '../components/delivery/lib/mobile-delivery-runtime'

export type MobileAuthState =
  | { authenticated: true; device: DeliveryMobileWebDevice }
  | { authenticated: false }

type UnauthorizedListener = () => void

const unauthorizedListeners = new Set<UnauthorizedListener>()

export function subscribeMobileUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener()
  }
}

export async function fetchMobileAuthStatus(): Promise<MobileAuthState> {
  try {
    const response = await fetch('/mobile-auth/status', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    })
    if (response.status === 401) {
      return { authenticated: false }
    }
    if (!response.ok) {
      return { authenticated: false }
    }
    const payload = (await response.json()) as MobileAuthState
    return payload.authenticated ? payload : { authenticated: false }
  } catch {
    return { authenticated: false }
  }
}

export async function logoutMobileSession(): Promise<void> {
  await fetch('/mobile-auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-Delivery-Mobile-Client': '1' }
  }).catch(() => {})
  notifyUnauthorized()
}

function createMobileWebDeliveryApi(): DeliveryApi {
  const listeners = new Set<(event: DeliverySseEvent) => void>()
  const activeStreams = new Map<DeliverySseStreamName, { source: EventSource; refs: number }>()

  const closeStream = (stream: DeliverySseStreamName): void => {
    const entry = activeStreams.get(stream)
    if (!entry) {
      return
    }
    entry.source.close()
    activeStreams.delete(stream)
  }

  const openStream = (stream: DeliverySseStreamName): void => {
    const existing = activeStreams.get(stream)
    if (existing) {
      existing.refs += 1
      return
    }
    const source = new EventSource(`/mobile-api/events/${encodeURIComponent(stream)}`, {
      withCredentials: true
    })
    source.onmessage = (message) => {
      try {
        const parsed = JSON.parse(message.data) as DeliverySseEvent
        if (parsed && typeof parsed === 'object' && parsed.stream) {
          for (const listener of listeners) {
            listener(parsed)
          }
        }
      } catch {
        // Ignore malformed SSE payload.
      }
    }
    source.onerror = () => {
      void fetchMobileAuthStatus().then((auth) => {
        if (!auth.authenticated) {
          closeStream(stream)
          notifyUnauthorized()
        }
      })
    }
    activeStreams.set(stream, { source, refs: 1 })
  }

  return {
    getStatus: async (forceProbe = true): Promise<DeliveryConnectionStatus> => {
      const response = await fetch(`/mobile-api/status?force=${forceProbe ? '1' : '0'}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      })
      if (response.status === 401) {
        notifyUnauthorized()
        throw new Error('手机登录态已失效，请在电脑端重新扫码')
      }
      if (!response.ok) {
        throw new Error(`获取状态失败 (${response.status})`)
      }
      return (await response.json()) as DeliveryConnectionStatus
    },

    setConfig: async () => {
      throw new Error('修改后端连接模式请在电脑端操作')
    },

    startBackend: async () => {
      throw new Error('重启内置后端请在电脑端操作')
    },

    request: async <T = unknown>(
      options: DeliveryRequestOptions
    ): Promise<DeliveryRequestResult<T>> => {
      try {
        const response = await fetch('/mobile-api/request', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Delivery-Mobile-Client': '1'
          },
          body: JSON.stringify(options)
        })
        if (response.status === 401) {
          notifyUnauthorized()
          return {
            ok: false,
            status: 401,
            data: null as T,
            headers: {},
            error: '登录态已失效，请重新扫码配对'
          }
        }
        if (!response.ok) {
          return {
            ok: false,
            status: response.status,
            data: null as T,
            headers: {},
            error: `请求失败 (${response.status})`
          }
        }
        return (await response.json()) as DeliveryRequestResult<T>
      } catch (error) {
        return {
          ok: false,
          status: 0,
          data: null as T,
          headers: {},
          error: error instanceof Error ? error.message : '网络请求失败'
        }
      }
    },

    subscribeStream: async (stream: DeliverySseStreamName) => {
      openStream(stream)
      return { ok: true }
    },

    unsubscribeStream: async (stream: DeliverySseStreamName) => {
      const entry = activeStreams.get(stream)
      if (!entry) {
        return { ok: true }
      }
      if (entry.refs <= 1) {
        closeStream(stream)
      } else {
        entry.refs -= 1
      }
      return { ok: true }
    },

    onStreamEvent: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    openExternal: async (url: string) => {
      if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
        window.open(url.trim(), '_blank', 'noopener,noreferrer')
        return { ok: true }
      }
      return { ok: false }
    },

    openPath: async (targetPath: string) => {
      if (targetPath?.trim()) {
        try {
          await navigator.clipboard.writeText(targetPath.trim())
          toast.info(`已复制本机路径：${targetPath.trim()}`)
        } catch {
          toast.info(`本机路径（需在电脑端打开）：${targetPath.trim()}`)
        }
        return { ok: true }
      }
      return { ok: false, error: '路径为空' }
    }
  }
}

export function installMobileDeliveryWebBridge(): void {
  markDeliveryMobileWebClient()
  const win = window as unknown as { api?: { delivery?: DeliveryApi } }
  if (!win.api) {
    win.api = {}
  }
  win.api.delivery = createMobileWebDeliveryApi()
}
