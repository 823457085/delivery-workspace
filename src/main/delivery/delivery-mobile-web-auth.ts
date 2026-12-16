import crypto from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type {
  DeliveryMobileWebDevice,
  DeliveryMobileWebPairingOffer
} from '../../shared/delivery/delivery-ipc-types'
import type { PersistedMobileWebDevice } from './delivery-mobile-web-state'

export const MOBILE_WEB_SESSION_COOKIE = 'dw_mobile_session'
export const MOBILE_WEB_PAIRING_TTL_MS = 5 * 60 * 1000
export const MOBILE_WEB_SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60

export type PendingPairingToken = {
  token: string
  expiresAtMs: number
  baseUrl: string
  host: string
  port: number
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false
  }
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) {
    return {}
  }
  const result: Record<string, string> = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) {
      continue
    }
    const key = part.slice(0, idx).trim()
    const rawVal = part.slice(idx + 1).trim()
    if (!key) {
      continue
    }
    try {
      result[key] = decodeURIComponent(rawVal)
    } catch {
      result[key] = rawVal
    }
  }
  return result
}

export function isHttpsMobileRequest(request: IncomingMessage): boolean {
  const forwarded = String(request.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase()
  if (forwarded === 'https') {
    return true
  }
  return (request.socket as { encrypted?: boolean }).encrypted === true
}

export function resolveClientRemoteAddress(request: IncomingMessage): string {
  const rawRemote = String(request.socket.remoteAddress || '').replace(/^::ffff:/, '')
  const isLoopback = rawRemote === '127.0.0.1' || rawRemote === '::1' || rawRemote === ''
  if (isLoopback) {
    const forwarded = String(request.headers['x-forwarded-for'] || '')
      .split(',')[0]
      ?.trim()
      .replace(/^::ffff:/, '')
    if (forwarded && !/[\r\n\s]/.test(forwarded)) {
      return forwarded.slice(0, 64)
    }
  }
  return rawRemote
}

export function buildSessionCookie(
  rawToken: string,
  options?: { clear?: boolean; secure?: boolean }
): string {
  const secureFlag = options?.secure ? '; Secure' : ''
  if (options?.clear) {
    return `${MOBILE_WEB_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
  }
  return `${MOBILE_WEB_SESSION_COOKIE}=${encodeURIComponent(rawToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MOBILE_WEB_SESSION_MAX_AGE_SEC}${secureFlag}`
}

export function deriveDeviceLabel(userAgent: string): string {
  const ua = userAgent || ''
  let device = '手机浏览器'
  if (/iPhone/i.test(ua)) {
    device = 'iPhone'
  } else if (/iPad/i.test(ua)) {
    device = 'iPad'
  } else if (/Android/i.test(ua)) {
    device = 'Android'
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    device = 'Mac'
  } else if (/Windows/i.test(ua)) {
    device = 'Windows'
  }

  let browser = ''
  if (/MicroMessenger/i.test(ua)) {
    browser = '微信'
  } else if (/wxwork/i.test(ua)) {
    browser = '企业微信'
  } else if (/Edg|EdgiOS|EdgA/i.test(ua)) {
    browser = 'Edge'
  } else if (/CriOS|Chrome/i.test(ua)) {
    browser = 'Chrome'
  } else if (/FxiOS|Firefox/i.test(ua)) {
    browser = 'Firefox'
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari'
  }
  return browser ? `${device} · ${browser}` : device
}

export function toPublicMobileDevice(record: PersistedMobileWebDevice): DeliveryMobileWebDevice {
  return {
    id: record.id,
    label: record.label,
    userAgent: record.userAgent,
    remoteAddress: record.remoteAddress,
    pairedAt: record.pairedAt,
    lastSeenAt: record.lastSeenAt
  }
}

export function formatPairingOffer(pending: PendingPairingToken): DeliveryMobileWebPairingOffer {
  const ttlSeconds = Math.max(0, Math.floor((pending.expiresAtMs - Date.now()) / 1000))
  return {
    token: pending.token,
    url: `${pending.baseUrl}/pair?token=${encodeURIComponent(pending.token)}`,
    baseUrl: pending.baseUrl,
    host: pending.host,
    port: pending.port,
    expiresAt: new Date(pending.expiresAtMs).toISOString(),
    ttlSeconds
  }
}

export function createPairedMobileDevice(request: IncomingMessage): {
  rawSessionToken: string
  device: PersistedMobileWebDevice
} {
  const rawSessionToken = crypto.randomBytes(32).toString('base64url')
  const nowIso = new Date().toISOString()
  const userAgent = String(request.headers['user-agent'] || '').slice(0, 240)
  return {
    rawSessionToken,
    device: {
      id: crypto.randomUUID(),
      label: deriveDeviceLabel(userAgent),
      userAgent,
      remoteAddress: resolveClientRemoteAddress(request),
      pairedAt: nowIso,
      lastSeenAt: nowIso,
      tokenHash: hashSessionToken(rawSessionToken)
    }
  }
}

export function findMatchingMobileDevice(
  request: IncomingMessage,
  devices: PersistedMobileWebDevice[]
): PersistedMobileWebDevice | null {
  const rawSession = parseCookieHeader(request.headers.cookie)[MOBILE_WEB_SESSION_COOKIE]
  if (!rawSession) {
    return null
  }
  const candidateHash = hashSessionToken(rawSession)
  return devices.find((device) => constantTimeHexEqual(device.tokenHash, candidateHash)) ?? null
}
