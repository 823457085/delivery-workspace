export const DELIVERY_MODULE_IDS = [
  'today',
  'team-chat',
  'tasks-hub',
  'projects',
  'deployments',
  'interfaces',
  'ops-knowledge',
  'delivery-settings'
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
