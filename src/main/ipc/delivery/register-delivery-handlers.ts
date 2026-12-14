import { app, ipcMain, shell } from 'electron'
import { deliveryBridgeService } from '../../delivery/delivery-bridge-service'
import type {
  DeliveryBackendConfig,
  DeliveryRequestOptions,
  DeliverySseStreamName
} from '../../../shared/delivery/delivery-ipc-types'

let registered = false

export function registerDeliveryHandlers(): void {
  if (registered) {
    return
  }
  registered = true

  ipcMain.handle('delivery:getStatus', (_event, forceProbe?: boolean) =>
    deliveryBridgeService.getStatus(forceProbe !== false)
  )

  ipcMain.handle('delivery:setConfig', (_event, config: DeliveryBackendConfig) =>
    deliveryBridgeService.setConfig(config)
  )

  ipcMain.handle('delivery:startBackend', () => deliveryBridgeService.startBackend(true))

  ipcMain.handle('delivery:request', (_event, options: DeliveryRequestOptions) =>
    deliveryBridgeService.request(options)
  )

  ipcMain.handle('delivery:sse:subscribe', (event, stream: DeliverySseStreamName) => {
    deliveryBridgeService.subscribeStream(stream, event.sender)
    return { ok: true }
  })

  ipcMain.handle('delivery:sse:unsubscribe', (event, stream: DeliverySseStreamName) => {
    deliveryBridgeService.unsubscribeStream(stream, event.sender)
    return { ok: true }
  })

  ipcMain.handle('delivery:openExternal', async (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
      await shell.openExternal(url.trim())
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('delivery:openPath', async (_event, targetPath: string) => {
    if (typeof targetPath === 'string' && targetPath.trim()) {
      const error = await shell.openPath(targetPath.trim())
      return { ok: error === '', error: error || undefined }
    }
    return { ok: false, error: '路径为空' }
  })

  app.once('will-quit', () => {
    deliveryBridgeService.dispose()
  })

  // Warm-start the embedded Delivery backend in the background as soon as the desktop app boots.
  void deliveryBridgeService.ensureReady().catch((error) => {
    console.warn('[delivery-bridge] embedded backend warm-start failed:', error)
  })
}
