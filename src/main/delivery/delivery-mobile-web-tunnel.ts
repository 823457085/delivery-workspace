import { spawn, type ChildProcess } from 'node:child_process'
import type {
  DeliveryMobileWebTunnelConfig,
  DeliveryMobileWebTunnelStatus
} from '../../shared/delivery/delivery-ipc-types'
import {
  DEFAULT_MOBILE_WEB_TUNNEL_CONFIG,
  normalizeTunnelConfig
} from './delivery-mobile-web-state'
import {
  buildSshReverseTunnelArgs,
  deriveTunnelPublicUrl,
  summarizeSshError
} from './delivery-mobile-web-tunnel-args'

const MAX_RECENT_LOGS = 8
const READY_STABILITY_DELAY_MS = 1400
const RECONNECT_BASE_DELAY_MS = 3000
const RECONNECT_MAX_DELAY_MS = 30_000

export type SshTunnelSpawnFn = (
  command: string,
  args: string[],
  options: { stdio: ['ignore', 'pipe', 'pipe'] }
) => ChildProcess

export class DeliveryMobileWebTunnelManager {
  private config: DeliveryMobileWebTunnelConfig = { ...DEFAULT_MOBILE_WEB_TUNNEL_CONFIG }
  private enabled = false
  private state: DeliveryMobileWebTunnelStatus['state'] = 'stopped'
  private child: ChildProcess | null = null
  private activeLocalPort: number | null = null
  private startedAt: string | null = null
  private reconnectCount = 0
  private lastError: string | null = null
  private recentLogs: string[] = []
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private readyTimer: ReturnType<typeof setTimeout> | null = null
  private stopping = false
  private generation = 0
  private readonly spawnImpl: SshTunnelSpawnFn
  private readonly readyDelayMs: number

  constructor(options?: { spawnImpl?: SshTunnelSpawnFn; readyDelayMs?: number }) {
    this.spawnImpl = options?.spawnImpl ?? ((cmd, args, opts) => spawn(cmd, args, opts))
    this.readyDelayMs = options?.readyDelayMs ?? READY_STABILITY_DELAY_MS
  }

  hydrate(config: DeliveryMobileWebTunnelConfig, enabled: boolean): void {
    this.config = normalizeTunnelConfig(config)
    this.enabled = enabled
  }

  getConfig(): DeliveryMobileWebTunnelConfig {
    return { ...this.config }
  }

  isEnabled(): boolean {
    return this.enabled
  }

  getStatus(): DeliveryMobileWebTunnelStatus {
    return {
      state: this.state,
      enabled: this.enabled,
      config: { ...this.config },
      pid: this.child?.pid ?? null,
      startedAt: this.startedAt,
      reconnectCount: this.reconnectCount,
      effectivePublicUrl:
        this.state === 'connected' || this.state === 'connecting'
          ? deriveTunnelPublicUrl(this.config)
          : '',
      lastError: this.lastError,
      recentLogs: [...this.recentLogs]
    }
  }

  setConfig(next: Partial<DeliveryMobileWebTunnelConfig>): DeliveryMobileWebTunnelConfig {
    this.config = normalizeTunnelConfig({ ...this.config, ...next })
    return this.getConfig()
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.readyTimer) {
      clearTimeout(this.readyTimer)
      this.readyTimer = null
    }
  }

  private pushLog(line: string): void {
    const clean = line.trim()
    if (clean) {
      this.recentLogs = [...this.recentLogs.slice(-(MAX_RECENT_LOGS - 1)), clean]
    }
  }

  async start(
    localPort: number,
    configOverride?: Partial<DeliveryMobileWebTunnelConfig>
  ): Promise<DeliveryMobileWebTunnelStatus> {
    if (configOverride) {
      this.setConfig(configOverride)
    }
    const args = buildSshReverseTunnelArgs(this.config, localPort)
    await this.stop({ keepEnabledFlag: true })

    this.stopping = false
    this.enabled = true
    this.activeLocalPort = localPort
    this.reconnectCount = 0
    this.lastError = null
    this.recentLogs = []
    this.spawnProcess(args, ++this.generation)

    await new Promise<void>((resolve) => {
      const gen = this.generation
      const timer = setTimeout(resolve, this.readyDelayMs + 150)
      timer.unref()
      this.child?.once('exit', () => {
        if (this.generation === gen) {
          clearTimeout(timer)
          resolve()
        }
      })
    })
    return this.getStatus()
  }

  private spawnProcess(args: string[], gen: number): void {
    this.clearTimers()
    this.state = 'connecting'
    this.startedAt = new Date().toISOString()

    const proc = this.spawnImpl('ssh', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = proc
    const runStderr: string[] = []
    const consume = (chunk: Buffer | string): void => {
      for (const line of String(chunk).split(/\r?\n/)) {
        const trimmed = line.trim()
        if (trimmed) {
          runStderr.push(trimmed)
          this.pushLog(trimmed)
        }
      }
    }
    proc.stderr?.on('data', consume)
    proc.stdout?.on('data', consume)

    this.readyTimer = setTimeout(() => {
      if (this.generation === gen && this.child === proc && !this.stopping) {
        this.state = 'connected'
        this.lastError = null
      }
    }, this.readyDelayMs)
    this.readyTimer.unref()

    proc.once('error', (error) => {
      if (this.generation !== gen || this.child !== proc) {
        return
      }
      this.clearTimers()
      this.child = null
      this.state = 'error'
      this.lastError = `无法启动 ssh：${error.message}`
    })

    proc.once('exit', (code) => {
      if (this.generation !== gen || this.child !== proc) {
        return
      }
      const wasConnected = this.state === 'connected'
      this.clearTimers()
      this.child = null
      if (this.stopping || !this.enabled) {
        this.state = 'stopped'
        return
      }
      this.lastError = summarizeSshError(runStderr, code)
      if (!wasConnected && this.reconnectCount === 0) {
        this.state = 'error'
        return
      }
      this.state = 'connecting'
      this.reconnectCount += 1
      const delayMs = Math.min(
        RECONNECT_MAX_DELAY_MS,
        RECONNECT_BASE_DELAY_MS * 2 ** Math.min(this.reconnectCount - 1, 4)
      )
      this.reconnectTimer = setTimeout(() => {
        if (this.generation === gen && this.enabled && !this.stopping && this.activeLocalPort) {
          this.spawnProcess(buildSshReverseTunnelArgs(this.config, this.activeLocalPort), gen)
        }
      }, delayMs)
      this.reconnectTimer.unref()
    })
  }

  async stop(options?: { keepEnabledFlag?: boolean }): Promise<DeliveryMobileWebTunnelStatus> {
    this.stopping = true
    this.generation += 1
    this.clearTimers()
    if (!options?.keepEnabledFlag) {
      this.enabled = false
    }
    const proc = this.child
    this.child = null
    this.startedAt = null
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      await new Promise<void>((resolve) => {
        let done = false
        const finish = (): void => {
          if (!done) {
            done = true
            clearTimeout(hardTimer)
            resolve()
          }
        }
        proc.once('exit', finish)
        proc.once('error', finish)
        try {
          proc.kill('SIGTERM')
        } catch {
          finish()
          return
        }
        const hardTimer = setTimeout(() => {
          try {
            proc.kill('SIGKILL')
          } catch {
            // Ignore
          }
          finish()
        }, 3000)
        hardTimer.unref()
      })
    }
    this.state = 'stopped'
    return this.getStatus()
  }
}
