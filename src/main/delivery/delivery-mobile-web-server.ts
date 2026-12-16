import crypto from 'node:crypto'
import type http from 'node:http'
import type { IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'
import path from 'node:path'
import type {
  DeliveryConnectionStatus,
  DeliveryMobileWebDevice,
  DeliveryMobileWebPairingOffer,
  DeliveryMobileWebStatus,
  DeliveryMobileWebTunnelConfig,
  DeliveryRequestOptions,
  DeliveryRequestResult
} from '../../shared/delivery/delivery-ipc-types'
import { resolveEmbeddedDataRoot } from './delivery-embedded-host'
import {
  constantTimeHexEqual,
  createPairedMobileDevice,
  findMatchingMobileDevice,
  formatPairingOffer,
  MOBILE_WEB_PAIRING_TTL_MS,
  toPublicMobileDevice,
  type PendingPairingToken
} from './delivery-mobile-web-auth'
import {
  DEFAULT_MOBILE_WEB_TUNNEL_CONFIG,
  listMobileWebHostCandidates,
  loadMobileWebState,
  normalizePreferredHostInput,
  resolveSelectedEndpoint,
  saveMobileWebState,
  type PersistedMobileWebState
} from './delivery-mobile-web-state'
import { bindMobileWebHttpServer } from './delivery-mobile-web-http'
import { dispatchMobileWebRequest } from './delivery-mobile-web-routes'
import { resolveMobileStaticRoot } from './delivery-mobile-web-static'
import { DeliveryMobileWebTunnelManager, type SshTunnelSpawnFn } from './delivery-mobile-web-tunnel'
import { deliveryBridgeService } from './delivery-bridge-service'

export type MobileWebBridgeAdapter = {
  getStatus: (forceProbe?: boolean) => Promise<DeliveryConnectionStatus>
  request: <T = unknown>(options: DeliveryRequestOptions) => Promise<DeliveryRequestResult<T>>
  getActiveBaseUrl: () => Promise<string | null>
}
export type DeliveryMobileWebServerOptions = {
  stateFilePath?: string
  staticRoot?: string
  portOverride?: number
  bridge?: MobileWebBridgeAdapter
  tunnelSpawnImpl?: SshTunnelSpawnFn
  tunnelReadyDelayMs?: number
}

const LAST_SEEN_PERSIST_INTERVAL_MS = 60_000

export class DeliveryMobileWebServer {
  private readonly stateFilePath: string
  private readonly explicitStaticRoot?: string
  private readonly portOverride?: number
  private readonly bridge: MobileWebBridgeAdapter
  private readonly tunnel: DeliveryMobileWebTunnelManager
  private stateLoaded = false
  private state: PersistedMobileWebState = {
    enabled: false,
    preferredHost: '',
    preferredPort: 5298,
    tunnelEnabled: false,
    tunnelConfig: { ...DEFAULT_MOBILE_WEB_TUNNEL_CONFIG },
    devices: []
  }
  private server: http.Server | null = null
  private activePort: number | null = null
  private lastError: string | null = null
  private pendingTokens: PendingPairingToken[] = []
  private readonly sockets = new Set<Socket>()
  private readonly sseControllers = new Set<AbortController>()
  private readonly lastSeenPersistAt = new Map<string, number>()

  constructor(options?: DeliveryMobileWebServerOptions) {
    this.stateFilePath =
      options?.stateFilePath ??
      path.join(path.dirname(resolveEmbeddedDataRoot()), 'delivery-mobile-web-state.json')
    this.explicitStaticRoot = options?.staticRoot
    this.portOverride = options?.portOverride
    this.bridge = options?.bridge ?? deliveryBridgeService
    this.tunnel = new DeliveryMobileWebTunnelManager({
      spawnImpl: options?.tunnelSpawnImpl,
      readyDelayMs: options?.tunnelReadyDelayMs
    })
  }

  private async ensureStateLoaded(): Promise<void> {
    if (this.stateLoaded) {
      return
    }
    this.stateLoaded = true
    this.state = await loadMobileWebState(this.stateFilePath)
    this.tunnel.hydrate(this.state.tunnelConfig, this.state.tunnelEnabled)
  }

  private async persistState(): Promise<void> {
    this.state.tunnelConfig = this.tunnel.getConfig()
    this.state.tunnelEnabled = this.tunnel.isEnabled()
    await saveMobileWebState(this.stateFilePath, this.state)
  }

  private getLatestOffer(): DeliveryMobileWebPairingOffer | null {
    const now = Date.now()
    this.pendingTokens = this.pendingTokens.filter((item) => item.expiresAtMs > now)
    const latest = this.pendingTokens.at(-1)
    return this.server && this.activePort !== null && latest ? formatPairingOffer(latest) : null
  }

  private async buildStatus(): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    const hosts = listMobileWebHostCandidates()
    const tunnelStatus = this.tunnel.getStatus()
    const running = Boolean(this.server && this.activePort !== null)
    const endpoint = resolveSelectedEndpoint({
      preferredHost: this.state.preferredHost,
      tunnelPublicUrl: tunnelStatus.effectivePublicUrl,
      candidates: hosts,
      localPort: this.activePort
    })
    return {
      running,
      enabled: this.state.enabled,
      port: this.activePort,
      preferredHost: this.state.preferredHost,
      selectedHost: endpoint.selectedHost,
      baseUrl: running ? endpoint.baseUrl : '',
      hosts,
      devices: this.state.devices.map(toPublicMobileDevice),
      activeOffer: this.getLatestOffer(),
      staticBundleReady: (await resolveMobileStaticRoot(this.explicitStaticRoot)) !== null,
      tunnel: tunnelStatus,
      error: this.lastError
    }
  }

  async restoreIfEnabled(): Promise<void> {
    await this.ensureStateLoaded()
    if (!this.state.enabled) {
      return
    }
    const status = await this.start().catch(() => null)
    if (status?.running && this.state.tunnelEnabled && this.state.tunnelConfig.sshTarget) {
      await this.startTunnel().catch((err) =>
        console.warn('[delivery-mobile-web] auto-start tunnel failed:', err)
      )
    }
  }

  async getStatus(): Promise<DeliveryMobileWebStatus> {
    return this.buildStatus()
  }

  private createRouteContext() {
    return {
      explicitStaticRoot: this.explicitStaticRoot,
      sseControllers: this.sseControllers,
      authenticate: (req: IncomingMessage) => this.authenticateRequest(req),
      consumePairingToken: (token: string, req: IncomingMessage) =>
        this.consumePairingToken(token, req),
      revokeDevice: async (deviceId: string) => {
        await this.revokeDevice(deviceId)
      },
      getBridgeStatus: (force: boolean) => this.bridge.getStatus(force),
      proxyBridgeRequest: (opts: DeliveryRequestOptions) => this.bridge.request(opts),
      getBridgeActiveBaseUrl: () => this.bridge.getActiveBaseUrl()
    }
  }

  async start(): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    if (this.server && this.activePort !== null) {
      if (!this.state.enabled) {
        this.state.enabled = true
        await this.persistState()
      }
      if (!this.getLatestOffer()) {
        this.mintPairingToken()
      }
      return this.buildStatus()
    }
    try {
      const routeCtx = this.createRouteContext()
      const bound = await bindMobileWebHttpServer({
        portOverride: this.portOverride,
        sockets: this.sockets,
        onRequest: (req, res) => void dispatchMobileWebRequest(routeCtx, req, res)
      })
      this.server = bound.server
      this.activePort = bound.port
      this.lastError = null
      this.state.enabled = true
      if (this.portOverride === undefined) {
        this.state.preferredPort = bound.port
      }
      await this.persistState()
      if (!this.getLatestOffer()) {
        this.mintPairingToken()
      }
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error)
    }
    return this.buildStatus()
  }

  async stop(options?: { keepEnabledFlag?: boolean }): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    await this.tunnel.stop({ keepEnabledFlag: options?.keepEnabledFlag })
    for (const c of this.sseControllers) {
      c.abort()
    }
    this.sseControllers.clear()
    this.pendingTokens = []
    const srv = this.server
    this.server = null
    this.activePort = null
    for (const s of this.sockets) {
      s.destroy()
    }
    this.sockets.clear()
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()))
    }
    if (!options?.keepEnabledFlag) {
      this.state.enabled = false
      await this.persistState()
    }
    return this.buildStatus()
  }

  private mintPairingToken(hostOverride?: string): PendingPairingToken | null {
    if (this.activePort === null) {
      return null
    }
    const now = Date.now()
    this.pendingTokens = this.pendingTokens.filter((item) => item.expiresAtMs > now)
    const endpoint = resolveSelectedEndpoint({
      preferredHost: hostOverride !== undefined ? hostOverride : this.state.preferredHost,
      tunnelPublicUrl: this.tunnel.getStatus().effectivePublicUrl,
      candidates: listMobileWebHostCandidates(),
      localPort: this.activePort
    })
    const entry: PendingPairingToken = {
      token: crypto.randomBytes(24).toString('base64url'),
      expiresAtMs: now + MOBILE_WEB_PAIRING_TTL_MS,
      baseUrl: endpoint.baseUrl,
      host: endpoint.selectedHost,
      port: endpoint.port
    }
    this.pendingTokens = [...this.pendingTokens.slice(-1), entry]
    return entry
  }

  async createPairingOffer(hostOverride?: string): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    if (!this.server || this.activePort === null) {
      await this.start()
    }
    this.mintPairingToken(hostOverride)
    return this.buildStatus()
  }

  async setPreferredHost(host: string): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    this.state.preferredHost = normalizePreferredHostInput(host)
    await this.persistState()
    this.mintPairingToken()
    return this.buildStatus()
  }

  async startTunnel(
    config?: Partial<DeliveryMobileWebTunnelConfig>
  ): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    if (!this.server || this.activePort === null) {
      await this.start()
    }
    if (this.activePort === null) {
      throw new Error(this.lastError || '手机交付台服务尚未启动')
    }
    await this.tunnel.start(this.activePort, config)
    await this.persistState()
    this.mintPairingToken()
    return this.buildStatus()
  }

  async stopTunnel(): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    await this.tunnel.stop()
    await this.persistState()
    this.mintPairingToken()
    return this.buildStatus()
  }

  async revokeDevice(deviceId: string): Promise<DeliveryMobileWebStatus> {
    await this.ensureStateLoaded()
    const before = this.state.devices.length
    this.state.devices = this.state.devices.filter((item) => item.id !== deviceId)
    if (this.state.devices.length !== before) {
      await this.persistState()
    }
    return this.buildStatus()
  }

  dispose(): void {
    void this.stop({ keepEnabledFlag: true })
  }

  private authenticateRequest(request: IncomingMessage): DeliveryMobileWebDevice | null {
    const matched = findMatchingMobileDevice(request, this.state.devices)
    if (!matched) {
      return null
    }
    matched.lastSeenAt = new Date().toISOString()
    const nowMs = Date.now()
    if (nowMs - (this.lastSeenPersistAt.get(matched.id) ?? 0) >= LAST_SEEN_PERSIST_INTERVAL_MS) {
      this.lastSeenPersistAt.set(matched.id, nowMs)
      void this.persistState().catch(() => {})
    }
    return toPublicMobileDevice(matched)
  }

  private async consumePairingToken(
    incomingToken: string,
    request: IncomingMessage
  ): Promise<{ rawSessionToken: string } | null> {
    const now = Date.now()
    this.pendingTokens = this.pendingTokens.filter((item) => item.expiresAtMs > now)
    const idx = this.pendingTokens.findIndex((item) =>
      constantTimeHexEqual(item.token, incomingToken)
    )
    if (idx === -1) {
      return null
    }
    this.pendingTokens.splice(idx, 1)
    const { rawSessionToken, device } = createPairedMobileDevice(request)
    this.state.devices = [device, ...this.state.devices.slice(0, 29)]
    await this.persistState()
    return { rawSessionToken }
  }
}

export const deliveryMobileWebServer = new DeliveryMobileWebServer()
