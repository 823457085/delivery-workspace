import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type {
  DeliveryBackendConfig,
  DeliveryConnectionStatus
} from '../../shared/delivery/delivery-ipc-types'
import { normalizeLocalBaseUrl } from './delivery-http-helpers'

const CONFIG_FILE = path.join(os.homedir(), '.delivery-workspace-bridge.json')
export const DEFAULT_LEGACY_DIR = path.join(
  os.homedir(),
  'Desktop',
  '工作台',
  'Delivery-share-2026-09-24'
)

export async function loadDeliveryBridgeConfig(): Promise<DeliveryBackendConfig> {
  if (process.env.DELIVERY_EXTERNAL_URL) {
    const normalized = normalizeLocalBaseUrl(process.env.DELIVERY_EXTERNAL_URL)
    if (normalized) {
      return { mode: 'external', baseUrl: normalized }
    }
  }
  try {
    const parsed = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8')) as DeliveryBackendConfig
    if (parsed && typeof parsed === 'object') {
      const mode = parsed.mode === 'external' && parsed.baseUrl ? 'external' : 'embedded'
      return {
        mode,
        baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : undefined,
        workspaceDir: typeof parsed.workspaceDir === 'string' ? parsed.workspaceDir : undefined
      }
    }
  } catch {
    // Fall back to default embedded mode.
  }
  return { mode: 'embedded' }
}

export async function saveDeliveryBridgeConfig(config: DeliveryBackendConfig): Promise<void> {
  await fs.writeFile(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
}

export type DeliveryHealthPayload = {
  ok?: boolean
  app?: string
  source?: string
  version?: DeliveryConnectionStatus['version']
}

export async function probeDeliveryHealth(baseUrl: string): Promise<DeliveryHealthPayload | null> {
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
    const payload = (await response.json()) as DeliveryHealthPayload
    return payload?.ok === true ? payload : null
  } catch {
    return null
  }
}

export async function stopManagedChildProcess(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return
  }
  await new Promise<void>((resolve) => {
    let settled = false
    const done = (): void => {
      if (!settled) {
        settled = true
        clearTimeout(killTimer)
        clearTimeout(hardTimer)
        resolve()
      }
    }
    child.once('exit', done)
    child.once('error', done)
    try {
      child.kill('SIGTERM')
    } catch {
      done()
      return
    }
    const killTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        done()
      }
    }, 6000)
    const hardTimer = setTimeout(done, 8000)
    killTimer.unref()
    hardTimer.unref()
  })
}
