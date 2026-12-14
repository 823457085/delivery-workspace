import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { WebContents } from 'electron'
import type {
  DeliveryBackendConfig,
  DeliveryConnectionStatus,
  DeliveryRequestOptions,
  DeliveryRequestResult,
  DeliverySseStreamName
} from '../../shared/delivery/delivery-ipc-types'
import {
  findFreeLocalPort,
  launchEmbeddedBackendProcess,
  prepareEmbeddedDataRoot,
  resolveEmbeddedBackendDir,
  resolveEmbeddedDataRoot
} from './delivery-embedded-host'
import { normalizeLocalBaseUrl, parseUrlPort, proxyDeliveryHttp } from './delivery-http-helpers'
import { DeliverySseManager } from './delivery-sse-manager'

const CONFIG_FILE = path.join(os.homedir(), '.delivery-workspace-bridge.json')
const DEFAULT_LEGACY_DIR = path.join(os.homedir(), 'Desktop', '工作台', 'Delivery-share-2026-09-24')

type HealthPayload = {
  ok?: boolean
  app?: string
  source?: string
  version?: DeliveryConnectionStatus['version']
}

export class DeliveryBridgeService {
  private config: DeliveryBackendConfig = { mode: 'embedded' }
  private configLoaded = false
  private activeBaseUrl: string | null = null
  private managedChild: ChildProcess | null = null
  private managedPort: number | null = null
  private startPromise: Promise<DeliveryConnectionStatus> | null = null
  private lastStatus: DeliveryConnectionStatus = {
    connected: false,
    mode: 'embedded',
    baseUrl: '',
    port: null,
    app: null,
    source: null,
    managedByApp: false,
    starting: false,
    workspaceDir: DEFAULT_LEGACY_DIR,
    dataDir: '',
    lastCheckedAt: '',
    error: null
  }
  private readonly sse = new DeliverySseManager(async () => {
    if (this.activeBaseUrl) {
      return this.activeBaseUrl
    }
    const status = await this.getStatus(true)
    return status.connected ? this.activeBaseUrl : null
  })

  private async ensureConfigLoaded(): Promise<void> {
    if (this.configLoaded) {
      return
    }
    this.configLoaded = true
    if (process.env.DELIVERY_EXTERNAL_URL) {
      const normalized = normalizeLocalBaseUrl(process.env.DELIVERY_EXTERNAL_URL)
      if (normalized) {
        this.config = { mode: 'external', baseUrl: normalized }
        return
      }
    }
    try {
      const parsed = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8')) as DeliveryBackendConfig
      if (parsed && typeof parsed === 'object') {
        const mode = parsed.mode === 'external' && parsed.baseUrl ? 'external' : 'embedded'
        this.config = {
          mode,
          baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : undefined,
          workspaceDir: typeof parsed.workspaceDir === 'string' ? parsed.workspaceDir : undefined
        }
      }
    } catch {
      this.config = { mode: 'embedded' }
    }
  }

  private getEffectiveMode(): 'embedded' | 'external' {
    return this.config.mode === 'external' &&
      Boolean(normalizeLocalBaseUrl(this.config.baseUrl || ''))
      ? 'external'
      : 'embedded'
  }

  private getDataDir(): string {
    return resolveEmbeddedDataRoot()
  }

  private async probeHealth(baseUrl: string): Promise<HealthPayload | null> {
    try {
      const parsed = new URL(baseUrl)
      const response = await fetch(`${baseUrl}/api/health`, {
        method: 'GET',
        headers: { Host: parsed.host, Accept: 'application/json' },
        signal: AbortSignal.timeout(2000)
      })
      if (!response.ok) {
        return null
      }
      const payload = (await response.json()) as HealthPayload
      return payload?.ok === true ? payload : null
    } catch {
      return null
    }
  }

  private stopManagedChild(): void {
    const child = this.managedChild
    this.managedChild = null
    this.managedPort = null
    if (child && !child.killed) {
      try {
        child.kill('SIGTERM')
      } catch {
        // Ignore exit race.
      }
    }
  }

  private buildStatus(
    connected: boolean,
    baseUrl: string,
    health: HealthPayload | null,
    error: string | null
  ): DeliveryConnectionStatus {
    const mode = this.getEffectiveMode()
    return {
      connected,
      mode,
      baseUrl,
      port: baseUrl ? parseUrlPort(baseUrl) : null,
      app: health?.app ?? (connected ? 'Delivery Workspace' : null),
      source: health?.source ?? (mode === 'embedded' ? 'embedded' : null),
      managedByApp: mode === 'embedded' && this.managedChild !== null,
      starting: this.startPromise !== null,
      workspaceDir: this.config.workspaceDir?.trim() || DEFAULT_LEGACY_DIR,
      dataDir: this.getDataDir(),
      lastCheckedAt: new Date().toISOString(),
      error,
      version: health?.version
    }
  }

  async ensureReady(): Promise<DeliveryConnectionStatus> {
    await this.ensureConfigLoaded()
    if (this.getEffectiveMode() === 'embedded') {
      return this.startBackend()
    }
    return this.getStatus(true)
  }

  async getStatus(forceProbe = true): Promise<DeliveryConnectionStatus> {
    await this.ensureConfigLoaded()
    if (!forceProbe && this.lastStatus.connected && this.activeBaseUrl) {
      return this.lastStatus
    }

    const mode = this.getEffectiveMode()
    if (mode === 'external') {
      const externalUrl = normalizeLocalBaseUrl(this.config.baseUrl || '') || ''
      const health = externalUrl ? await this.probeHealth(externalUrl) : null
      if (health && externalUrl) {
        this.activeBaseUrl = externalUrl
        this.lastStatus = this.buildStatus(true, externalUrl, health, null)
        return this.lastStatus
      }
      this.activeBaseUrl = null
      this.lastStatus = this.buildStatus(
        false,
        externalUrl,
        null,
        `无法连接外部后端 ${externalUrl}`
      )
      return this.lastStatus
    }

    if (this.managedPort) {
      const embeddedUrl = `http://127.0.0.1:${this.managedPort}`
      const health = await this.probeHealth(embeddedUrl)
      if (health) {
        this.activeBaseUrl = embeddedUrl
        this.lastStatus = this.buildStatus(true, embeddedUrl, health, null)
        return this.lastStatus
      }
    }

    // Automatically spin up the embedded backend inside the desktop app.
    return this.startBackend()
  }

  async setConfig(next: DeliveryBackendConfig): Promise<DeliveryConnectionStatus> {
    await this.ensureConfigLoaded()
    const nextMode = next.mode === 'external' ? 'external' : 'embedded'
    const baseUrl =
      next.baseUrl !== undefined ? (normalizeLocalBaseUrl(next.baseUrl) ?? '') : this.config.baseUrl
    const workspaceDir =
      next.workspaceDir !== undefined ? next.workspaceDir.trim() : this.config.workspaceDir

    this.config = {
      mode: nextMode === 'external' && baseUrl ? 'external' : 'embedded',
      ...(baseUrl ? { baseUrl } : {}),
      ...(workspaceDir ? { workspaceDir } : {})
    }
    await fs.writeFile(CONFIG_FILE, `${JSON.stringify(this.config, null, 2)}\n`, 'utf8')
    this.activeBaseUrl = null

    if (this.config.mode === 'external') {
      this.stopManagedChild()
    }
    const status = await this.getStatus(true)
    if (status.connected) {
      this.sse.restartAll()
    }
    return status
  }

  async startBackend(restart = false): Promise<DeliveryConnectionStatus> {
    await this.ensureConfigLoaded()
    if (this.getEffectiveMode() === 'external') {
      return this.getStatus(true)
    }
    if (restart) {
      this.stopManagedChild()
      this.activeBaseUrl = null
    }
    if (this.managedPort && !restart) {
      const existingUrl = `http://127.0.0.1:${this.managedPort}`
      const health = await this.probeHealth(existingUrl)
      if (health) {
        this.activeBaseUrl = existingUrl
        this.lastStatus = this.buildStatus(true, existingUrl, health, null)
        return this.lastStatus
      }
    }
    if (this.startPromise) {
      return this.startPromise
    }

    this.startPromise = (async () => {
      const backendDir = resolveEmbeddedBackendDir()
      if (!backendDir) {
        this.lastStatus = this.buildStatus(
          false,
          '',
          null,
          '应用包内缺少内置 delivery-backend 模块'
        )
        return this.lastStatus
      }

      const dataRoot = this.getDataDir()
      await prepareEmbeddedDataRoot(backendDir, dataRoot, this.config.workspaceDir)
      const port = await findFreeLocalPort(5299, 5329)
      const child = await launchEmbeddedBackendProcess({ backendDir, dataRoot, port })
      this.managedChild = child
      this.managedPort = port
      child.once('exit', () => {
        if (this.managedChild === child) {
          this.managedChild = null
          this.managedPort = null
        }
      })

      const targetUrl = `http://127.0.0.1:${port}`
      const deadline = Date.now() + 25_000
      while (Date.now() < deadline) {
        const health = await this.probeHealth(targetUrl)
        if (health) {
          this.activeBaseUrl = targetUrl
          this.lastStatus = this.buildStatus(true, targetUrl, health, null)
          this.sse.restartAll()
          return this.lastStatus
        }
        if (this.managedChild === null) {
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 400))
      }

      this.lastStatus = this.buildStatus(
        false,
        targetUrl,
        null,
        `内置后端启动超时，可查看日志：${path.join(dataRoot, 'embedded-backend.log')}`
      )
      return this.lastStatus
    })().finally(() => {
      this.startPromise = null
    })

    return this.startPromise
  }

  async request<T = unknown>(options: DeliveryRequestOptions): Promise<DeliveryRequestResult<T>> {
    if (!this.activeBaseUrl) {
      const status = await this.getStatus(true)
      if (!status.connected || !this.activeBaseUrl) {
        return {
          ok: false,
          status: 503,
          data: null as T,
          headers: {},
          error: status.error || 'Delivery 内置后端尚未就绪'
        }
      }
    }
    return proxyDeliveryHttp<T>(this.activeBaseUrl, options)
  }

  subscribeStream(stream: DeliverySseStreamName, sender: WebContents): void {
    this.sse.subscribe(stream, sender)
  }

  unsubscribeStream(stream: DeliverySseStreamName, sender: WebContents): void {
    this.sse.unsubscribe(stream, sender)
  }

  dispose(): void {
    this.sse.dispose()
    this.stopManagedChild()
  }
}

export const deliveryBridgeService = new DeliveryBridgeService()
