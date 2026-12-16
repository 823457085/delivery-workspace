import { ipcRenderer } from 'electron'
import type { DeliveryApi } from './delivery-api'
import type { DeliverySseEvent } from '../../../shared/delivery/delivery-ipc-types'

export const deliveryApi: DeliveryApi = {
  getPersonalAgentPlan: () => ipcRenderer.invoke('delivery:personalAgent:plan'),
  getStatus: (forceProbe) => ipcRenderer.invoke('delivery:getStatus', forceProbe),
  setConfig: (config) => ipcRenderer.invoke('delivery:setConfig', config),
  startBackend: () => ipcRenderer.invoke('delivery:startBackend'),
  request: (options) => ipcRenderer.invoke('delivery:request', options),
  subscribeStream: (stream) => ipcRenderer.invoke('delivery:sse:subscribe', stream),
  unsubscribeStream: (stream) => ipcRenderer.invoke('delivery:sse:unsubscribe', stream),
  onStreamEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: DeliverySseEvent): void => {
      listener(payload)
    }
    ipcRenderer.on('delivery:sse:event', handler)
    return () => {
      ipcRenderer.removeListener('delivery:sse:event', handler)
    }
  },
  openExternal: (url) => ipcRenderer.invoke('delivery:openExternal', url),
  openPath: (targetPath) => ipcRenderer.invoke('delivery:openPath', targetPath),
  getMobileWebStatus: () => ipcRenderer.invoke('delivery:mobileWeb:getStatus'),
  startMobileWeb: () => ipcRenderer.invoke('delivery:mobileWeb:start'),
  stopMobileWeb: () => ipcRenderer.invoke('delivery:mobileWeb:stop'),
  createMobileWebPairingOffer: (host) =>
    ipcRenderer.invoke('delivery:mobileWeb:createPairingOffer', host),
  setMobileWebPreferredHost: (host) =>
    ipcRenderer.invoke('delivery:mobileWeb:setPreferredHost', host),
  revokeMobileWebDevice: (deviceId) =>
    ipcRenderer.invoke('delivery:mobileWeb:revokeDevice', deviceId),
  startMobileWebTunnel: (config) => ipcRenderer.invoke('delivery:mobileWeb:startTunnel', config),
  stopMobileWebTunnel: () => ipcRenderer.invoke('delivery:mobileWeb:stopTunnel'),
  getExternalCodexLocks: (forceRefresh) =>
    ipcRenderer.invoke('delivery:codexLocks:list', forceRefresh)
}
