export const DELIVERY_MODULE_IDS = [
  'today',
  'team-chat',
  'tasks-hub',
  'projects',
  'deployments',
  'interfaces',
  'ops-knowledge',
  'delivery-settings',
  'personal-agent'
] as const

export type DeliveryModuleId = (typeof DELIVERY_MODULE_IDS)[number]

export type DeliveryModuleGroupId = 'core' | 'engineering' | 'governance'

export type DeliveryBackendConfig = {
  mode?: 'embedded' | 'external'
  baseUrl?: string
  workspaceDir?: string
}

export type DeliveryConnectionStatus = {
  connected: boolean
  mode: 'embedded' | 'external'
  baseUrl: string
  port: number | null
  app: string | null
  source: string | null
  managedByApp: boolean
  starting: boolean
  workspaceDir: string
  dataDir: string
  lastCheckedAt: string
  error: string | null
  version?: {
    frontend?: { id?: string; builtAt?: string }
    backend?: { startedAt?: string }
  }
}

export type DeliveryHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type DeliveryRequestOptions = {
  path: string
  method?: DeliveryHttpMethod
  body?: unknown
  confirmed?: boolean
  headers?: Record<string, string>
  timeoutMs?: number
}

export type DeliveryRequestResult<T = unknown> = {
  ok: boolean
  status: number
  data: T
  headers: Record<string, string>
  error?: string
}

export type DeliverySseStreamName = 'workspace' | 'agent-runtimes' | 'workflow'

export type DeliverySseEvent = {
  stream: DeliverySseStreamName
  event: string
  data: unknown
  receivedAt: string
}

export type DeliveryMobileWebHostCandidate = {
  address: string
  interfaceName: string
  kind: 'lan' | 'tailscale' | 'other'
  label: string
}

export type DeliveryMobileWebDevice = {
  id: string
  label: string
  userAgent: string
  remoteAddress: string
  pairedAt: string
  lastSeenAt: string
}

export type DeliveryMobileWebPairingOffer = {
  token: string
  url: string
  baseUrl: string
  host: string
  port: number
  expiresAt: string
  ttlSeconds: number
}

export type DeliveryMobileWebTunnelConfig = {
  sshTarget: string
  sshPort: number
  identityFile: string
  remoteBindHost: '127.0.0.1' | '0.0.0.0'
  remotePort: number
  publicUrl: string
}

export type DeliveryMobileWebTunnelStatus = {
  state: 'stopped' | 'connecting' | 'connected' | 'error'
  enabled: boolean
  config: DeliveryMobileWebTunnelConfig
  pid: number | null
  startedAt: string | null
  reconnectCount: number
  effectivePublicUrl: string
  lastError: string | null
  recentLogs: string[]
}

export type DeliveryExternalCodexHolderKind =
  | 'delivery-web'
  | 'codex-desktop'
  | 'codex-cli'
  | 'other'

export type DeliveryExternalCodexLock = {
  threadId: string
  pid: number
  parentPid: number | null
  holderKind: DeliveryExternalCodexHolderKind
  holderLabel: string
  detail: string
  lockPath: string
  detectedAt: string
}

export type DeliveryMobileWebStatus = {
  running: boolean
  enabled: boolean
  port: number | null
  preferredHost: string
  selectedHost: string
  baseUrl: string
  hosts: DeliveryMobileWebHostCandidate[]
  devices: DeliveryMobileWebDevice[]
  activeOffer: DeliveryMobileWebPairingOffer | null
  staticBundleReady: boolean
  tunnel: DeliveryMobileWebTunnelStatus
  error: string | null
}
