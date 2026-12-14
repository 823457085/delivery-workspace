import type {
  DeliveryRequestOptions,
  DeliveryRequestResult
} from '../../shared/delivery/delivery-ipc-types'

export function normalizeLocalBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
      return null
    }
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return null
  }
}

export function validateDeliveryApiPath(rawPath: string): string {
  const trimmed = rawPath.trim()
  if (!trimmed.startsWith('/api/') || trimmed.includes('..') || /[\r\n]/.test(trimmed)) {
    throw new Error(`Invalid Delivery API path: ${rawPath}`)
  }
  return trimmed
}

export function parseUrlPort(baseUrl: string): number | null {
  try {
    const parsed = new URL(baseUrl)
    const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80))
    return Number.isInteger(port) ? port : null
  } catch {
    return null
  }
}

export async function proxyDeliveryHttp<T>(
  baseUrl: string,
  options: DeliveryRequestOptions
): Promise<DeliveryRequestResult<T>> {
  const apiPath = validateDeliveryApiPath(options.path)
  const parsed = new URL(baseUrl)
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    Host: parsed.host,
    Origin: baseUrl,
    Accept: 'application/json, text/plain, */*',
    ...options.headers
  }
  if (options.confirmed) {
    headers['X-Delivery-Confirmed'] = 'yes'
  }

  let body: string | undefined
  if (method !== 'GET' && options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body)
  } else if (method !== 'GET' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
    body = '{}'
  }

  try {
    const response = await fetch(`${baseUrl}${apiPath}`, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(options.timeoutMs ?? 25_000)
    })
    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key.toLowerCase()] = value
    })
    const text = await response.text()
    let data: unknown = text
    const contentType = responseHeaders['content-type'] || ''
    if (contentType.includes('application/json') || text.startsWith('{') || text.startsWith('[')) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }
    if (!response.ok) {
      const message =
        data && typeof data === 'object'
          ? String(
              (data as Record<string, unknown>).details ||
                (data as Record<string, unknown>).message ||
                (data as Record<string, unknown>).error ||
                `HTTP ${response.status}`
            )
          : `HTTP ${response.status}`
      return {
        ok: false,
        status: response.status,
        data: data as T,
        headers: responseHeaders,
        error: message
      }
    }
    return { ok: true, status: response.status, data: data as T, headers: responseHeaders }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: null as T,
      headers: {},
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
