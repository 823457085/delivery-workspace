import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type {
  DeliveryMobileWebDevice,
  DeliveryMobileWebHostCandidate,
  DeliveryMobileWebTunnelConfig
} from '../../shared/delivery/delivery-ipc-types'

export const DEFAULT_MOBILE_WEB_TUNNEL_CONFIG: DeliveryMobileWebTunnelConfig = {
  sshTarget: '',
  sshPort: 22,
  identityFile: '',
  remoteBindHost: '127.0.0.1',
  remotePort: 5298,
  publicUrl: ''
}

export type PersistedMobileWebDevice = DeliveryMobileWebDevice & {
  tokenHash: string
}

export type PersistedMobileWebState = {
  enabled: boolean
  preferredHost: string
  preferredPort: number
  tunnelEnabled: boolean
  tunnelConfig: DeliveryMobileWebTunnelConfig
  devices: PersistedMobileWebDevice[]
}

function classifyIpv4Host(address: string, interfaceName: string): 'lan' | 'tailscale' | 'other' {
  const octets = address.split('.').map(Number)
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return 'other'
  }
  const [a, b] = octets
  if ((a === 100 && b >= 64 && b <= 127) || /^tailscale/i.test(interfaceName)) {
    return 'tailscale'
  }
  if (/^utun|^tun|^tap|^bridge/i.test(interfaceName)) {
    return 'other'
  }
  if ((a === 192 && b === 168) || a === 10 || (a === 172 && b >= 16 && b <= 31)) {
    return 'lan'
  }
  return 'other'
}

export function listMobileWebHostCandidates(): DeliveryMobileWebHostCandidate[] {
  const interfaces = os.networkInterfaces()
  const candidates: DeliveryMobileWebHostCandidate[] = []
  const seen = new Set<string>()
  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) {
      continue
    }
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) {
        continue
      }
      const address = entry.address.trim()
      if (!address || address.startsWith('169.254.') || seen.has(address)) {
        continue
      }
      seen.add(address)
      const kind = classifyIpv4Host(address, interfaceName)
      const tag = kind === 'tailscale' ? 'Tailscale' : kind === 'lan' ? '局域网' : '网卡'
      candidates.push({
        address,
        interfaceName,
        kind,
        label: `${address} (${tag} · ${interfaceName})`
      })
    }
  }
  candidates.sort((left, right) => {
    const rank = (item: DeliveryMobileWebHostCandidate): number => {
      if (item.kind === 'lan' && /^en0$|^en1$/i.test(item.interfaceName)) {
        return 0
      }
      return item.kind === 'lan' ? 1 : item.kind === 'tailscale' ? 2 : 3
    }
    return rank(left) - rank(right) || left.address.localeCompare(right.address)
  })
  return candidates
}

/** Accepts either a full public URL (`https://delivery.example.com`, `http://1.2.3.4:15298`) or a bare host/IP. */
export function normalizePreferredHostInput(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed || /[\s"'<>\\]/.test(trimmed)) {
    return ''
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
        return ''
      }
      return parsed.origin
    } catch {
      return ''
    }
  }
  const withoutTrailing = trimmed.replace(/\/+$/, '')
  if (/^[a-zA-Z0-9.-]+:\d{1,5}$/.test(withoutTrailing)) {
    try {
      const parsed = new URL(`http://${withoutTrailing}`)
      const port = Number(parsed.port)
      if (port >= 1 && port <= 65535) {
        return parsed.origin
      }
    } catch {
      return ''
    }
  }
  const bare = withoutTrailing.replace(/\/.*$/, '').trim()
  return /^[a-zA-Z0-9.-]+$/.test(bare) ? bare : ''
}

export function resolveSelectedEndpoint(options: {
  preferredHost: string
  tunnelPublicUrl?: string
  candidates: DeliveryMobileWebHostCandidate[]
  localPort: number | null
}): { selectedHost: string; baseUrl: string; port: number } {
  const fallbackPort = options.localPort ?? 5298
  const preferred = normalizePreferredHostInput(options.preferredHost)
  const effectiveTarget = preferred || normalizePreferredHostInput(options.tunnelPublicUrl || '')
  if (effectiveTarget && /^https?:\/\//i.test(effectiveTarget)) {
    const parsed = new URL(effectiveTarget)
    const resolvedPort = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80))
    return { selectedHost: parsed.origin, baseUrl: parsed.origin, port: resolvedPort }
  }
  const host = effectiveTarget || options.candidates[0]?.address || '127.0.0.1'
  return {
    selectedHost: host,
    baseUrl: options.localPort !== null ? `http://${host}:${options.localPort}` : '',
    port: fallbackPort
  }
}

export function normalizeTunnelConfig(
  raw: Partial<DeliveryMobileWebTunnelConfig> | undefined
): DeliveryMobileWebTunnelConfig {
  const sshPort =
    typeof raw?.sshPort === 'number' &&
    Number.isInteger(raw.sshPort) &&
    raw.sshPort >= 1 &&
    raw.sshPort <= 65535
      ? raw.sshPort
      : 22
  const remotePort =
    typeof raw?.remotePort === 'number' &&
    Number.isInteger(raw.remotePort) &&
    raw.remotePort >= 1 &&
    raw.remotePort <= 65535
      ? raw.remotePort
      : 5298
  const rawPublic = typeof raw?.publicUrl === 'string' ? raw.publicUrl.trim() : ''
  const publicUrl = rawPublic
    ? normalizePreferredHostInput(
        /^https?:\/\//i.test(rawPublic) ? rawPublic : `https://${rawPublic}`
      )
    : ''
  return {
    sshTarget: typeof raw?.sshTarget === 'string' ? raw.sshTarget.trim() : '',
    sshPort,
    identityFile: typeof raw?.identityFile === 'string' ? raw.identityFile.trim() : '',
    remoteBindHost: raw?.remoteBindHost === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1',
    remotePort,
    publicUrl
  }
}

export async function loadMobileWebState(stateFilePath: string): Promise<PersistedMobileWebState> {
  const fallback: PersistedMobileWebState = {
    enabled: false,
    preferredHost: '',
    preferredPort: 5298,
    tunnelEnabled: false,
    tunnelConfig: { ...DEFAULT_MOBILE_WEB_TUNNEL_CONFIG },
    devices: []
  }
  try {
    const parsed = JSON.parse(
      await fs.readFile(stateFilePath, 'utf8')
    ) as Partial<PersistedMobileWebState>
    if (!parsed || typeof parsed !== 'object') {
      return fallback
    }
    const devices = Array.isArray(parsed.devices)
      ? parsed.devices.filter(
          (item): item is PersistedMobileWebDevice =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.tokenHash === 'string' &&
            typeof item.label === 'string'
        )
      : []
    const preferredPort =
      typeof parsed.preferredPort === 'number' &&
      Number.isInteger(parsed.preferredPort) &&
      parsed.preferredPort >= 1024 &&
      parsed.preferredPort <= 65535
        ? parsed.preferredPort
        : 5298
    return {
      enabled: parsed.enabled === true,
      preferredHost:
        typeof parsed.preferredHost === 'string'
          ? normalizePreferredHostInput(parsed.preferredHost)
          : '',
      preferredPort,
      tunnelEnabled: parsed.tunnelEnabled === true,
      tunnelConfig: normalizeTunnelConfig(parsed.tunnelConfig),
      devices
    }
  } catch {
    return fallback
  }
}

export async function saveMobileWebState(
  stateFilePath: string,
  state: PersistedMobileWebState
): Promise<void> {
  await fs.mkdir(path.dirname(stateFilePath), { recursive: true, mode: 0o700 })
  const tempPath = `${stateFilePath}.${crypto.randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tempPath, `${JSON.stringify(state, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600
  })
  await fs.rename(tempPath, stateFilePath)
}
