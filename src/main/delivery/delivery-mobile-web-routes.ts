import type { IncomingMessage, ServerResponse } from 'node:http'
import type {
  DeliveryConnectionStatus,
  DeliveryMobileWebDevice,
  DeliveryRequestOptions,
  DeliveryRequestResult,
  DeliverySseStreamName
} from '../../shared/delivery/delivery-ipc-types'
import { buildSessionCookie, isHttpsMobileRequest } from './delivery-mobile-web-auth'
import {
  MOBILE_WEB_SSE_PATHS,
  proxyMobileSseStream,
  readJsonRequestBody,
  sendJson,
  sendPairingErrorHtml
} from './delivery-mobile-web-http'
import {
  MOBILE_WEB_ICON_SVG,
  MOBILE_WEB_MANIFEST_JSON,
  resolveMobileStaticRoot,
  serveMobileStaticAsset
} from './delivery-mobile-web-static'

export type MobileWebRouteContext = {
  explicitStaticRoot?: string
  sseControllers: Set<AbortController>
  authenticate: (request: IncomingMessage) => DeliveryMobileWebDevice | null
  consumePairingToken: (
    token: string,
    request: IncomingMessage
  ) => Promise<{ rawSessionToken: string } | null>
  revokeDevice: (deviceId: string) => Promise<void>
  getBridgeStatus: (forceProbe: boolean) => Promise<DeliveryConnectionStatus>
  proxyBridgeRequest: (options: DeliveryRequestOptions) => Promise<DeliveryRequestResult>
  getBridgeActiveBaseUrl: () => Promise<string | null>
}

export async function dispatchMobileWebRequest(
  ctx: MobileWebRouteContext,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  try {
    const method = (request.method || 'GET').toUpperCase()
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    const pathname = url.pathname

    if (pathname === '/pair' && method === 'GET') {
      const paired = await ctx.consumePairingToken(
        url.searchParams.get('token')?.trim() || '',
        request
      )
      if (!paired) {
        sendPairingErrorHtml(
          response,
          '配对二维码已过期或已被使用',
          '请回到电脑端 Delivery Workspace 的「设置 → 移动端」或「交付设置」刷新二维码后重新扫码。'
        )
        return
      }
      response.writeHead(302, {
        Location: '/',
        'Set-Cookie': buildSessionCookie(paired.rawSessionToken, {
          secure: isHttpsMobileRequest(request)
        }),
        'Cache-Control': 'no-store'
      })
      response.end()
      return
    }

    if (pathname === '/manifest.webmanifest' && (method === 'GET' || method === 'HEAD')) {
      const body = Buffer.from(MOBILE_WEB_MANIFEST_JSON, 'utf8')
      response.writeHead(200, {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Content-Length': String(body.length),
        'Cache-Control': 'no-cache'
      })
      response.end(method === 'HEAD' ? undefined : body)
      return
    }

    if (pathname === '/icon.svg' && (method === 'GET' || method === 'HEAD')) {
      const body = Buffer.from(MOBILE_WEB_ICON_SVG, 'utf8')
      response.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Length': String(body.length),
        'Cache-Control': 'public, max-age=86400'
      })
      response.end(method === 'HEAD' ? undefined : body)
      return
    }

    if (pathname === '/mobile-auth/status' && method === 'GET') {
      const device = ctx.authenticate(request)
      if (!device) {
        sendJson(response, 401, { authenticated: false })
        return
      }
      sendJson(response, 200, { authenticated: true, device })
      return
    }

    if (pathname === '/mobile-auth/logout' && method === 'POST') {
      if (request.headers['x-delivery-mobile-client'] !== '1') {
        sendJson(response, 403, { error: 'Forbidden' })
        return
      }
      const device = ctx.authenticate(request)
      if (device) {
        await ctx.revokeDevice(device.id)
      }
      sendJson(
        response,
        200,
        { ok: true },
        {
          'Set-Cookie': buildSessionCookie('', {
            clear: true,
            secure: isHttpsMobileRequest(request)
          })
        }
      )
      return
    }

    if (pathname === '/mobile-api/status' && method === 'GET') {
      if (!ctx.authenticate(request)) {
        sendJson(response, 401, { error: '未配对或登录态已失效，请在电脑端重新扫码' })
        return
      }
      const status = await ctx.getBridgeStatus(url.searchParams.get('force') !== '0')
      sendJson(response, 200, status)
      return
    }

    if (pathname === '/mobile-api/request' && method === 'POST') {
      if (!ctx.authenticate(request)) {
        sendJson(response, 401, { error: '未配对或登录态已失效，请在电脑端重新扫码' })
        return
      }
      if (request.headers['x-delivery-mobile-client'] !== '1') {
        sendJson(response, 403, { error: '缺少移动端请求校验头' })
        return
      }
      const payload = await readJsonRequestBody<DeliveryRequestOptions>(request)
      if (!payload || typeof payload.path !== 'string') {
        sendJson(response, 400, { error: '缺少有效的 API 路径' })
        return
      }
      sendJson(response, 200, await ctx.proxyBridgeRequest(payload))
      return
    }

    if (pathname.startsWith('/mobile-api/events/') && method === 'GET') {
      if (!ctx.authenticate(request)) {
        sendJson(response, 401, { error: '未配对或登录态已失效' })
        return
      }
      const streamName = pathname.slice('/mobile-api/events/'.length) as DeliverySseStreamName
      if (!Object.hasOwn(MOBILE_WEB_SSE_PATHS, streamName)) {
        sendJson(response, 404, { error: '未知的事件流名称' })
        return
      }
      await proxyMobileSseStream({
        stream: streamName,
        resolveBaseUrl: ctx.getBridgeActiveBaseUrl,
        request,
        response,
        activeControllers: ctx.sseControllers
      })
      return
    }

    const staticRoot = await resolveMobileStaticRoot(ctx.explicitStaticRoot)
    await serveMobileStaticAsset({
      staticRoot,
      pathname,
      method,
      response,
      onMissingBundle: () => {
        sendPairingErrorHtml(
          response,
          '移动端页面尚未构建',
          '请先在电脑端完成前端构建（out/renderer/mobile-delivery.html）后重试。'
        )
      }
    })
  } catch (error) {
    if (!response.headersSent && !response.destroyed) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : '移动端网关内部错误'
      })
    }
  }
}
