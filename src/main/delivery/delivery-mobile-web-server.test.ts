import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DeliveryMobileWebServer, type MobileWebBridgeAdapter } from './delivery-mobile-web-server'

function createMockBridge(): MobileWebBridgeAdapter {
  return {
    getStatus: async () => ({
      connected: true,
      mode: 'embedded',
      baseUrl: 'http://127.0.0.1:5299',
      port: 5299,
      app: 'Delivery Workspace',
      source: 'embedded',
      managedByApp: true,
      starting: false,
      workspaceDir: '/tmp/ws',
      dataDir: '/tmp/data',
      lastCheckedAt: new Date().toISOString(),
      error: null
    }),
    request: async <T = unknown>(options: { path: string; method?: string }) => ({
      ok: true,
      status: 200,
      data: { echoedPath: options.path, method: options.method ?? 'GET' } as T,
      headers: { 'content-type': 'application/json' }
    }),
    getActiveBaseUrl: async () => 'http://127.0.0.1:5299'
  }
}

describe('DeliveryMobileWebServer', () => {
  const servers: DeliveryMobileWebServer[] = []
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const srv of servers.splice(0)) {
      await srv.stop()
    }
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })

  async function setupServer(): Promise<{
    server: DeliveryMobileWebServer
    baseUrl: string
    staticDir: string
  }> {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-mobile-web-'))
    tempDirs.push(tempDir)
    const staticDir = path.join(tempDir, 'renderer')
    await fs.mkdir(path.join(staticDir, 'assets'), { recursive: true })
    await fs.writeFile(
      path.join(staticDir, 'mobile-delivery.html'),
      '<html><body>MOBILE OK</body></html>'
    )
    await fs.writeFile(
      path.join(staticDir, 'index.html'),
      '<html><body>DESKTOP SECRET</body></html>'
    )
    await fs.writeFile(path.join(staticDir, 'assets', 'app.js'), 'console.log("ok")')

    const server = new DeliveryMobileWebServer({
      stateFilePath: path.join(tempDir, 'state.json'),
      staticRoot: staticDir,
      portOverride: 0,
      bridge: createMockBridge()
    })
    servers.push(server)
    const status = await server.start()
    expect(status.running).toBe(true)
    expect(status.port).toBeGreaterThan(0)
    return { server, baseUrl: `http://127.0.0.1:${status.port}`, staticDir }
  }

  it('rejects unauthenticated API calls and pairs cleanly with a single-use QR token', async () => {
    const { server, baseUrl } = await setupServer()

    const unauthStatus = await fetch(`${baseUrl}/mobile-api/status`)
    expect(unauthStatus.status).toBe(401)

    const unauthReq = await fetch(`${baseUrl}/mobile-api/request`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-delivery-mobile-client': '1'
      },
      body: JSON.stringify({ path: '/api/health', method: 'GET' })
    })
    expect(unauthReq.status).toBe(401)

    const statusBefore = await server.getStatus()
    expect(statusBefore.activeOffer?.token).toBeTruthy()
    const token = statusBefore.activeOffer!.token

    const pairRes = await fetch(`${baseUrl}/pair?token=${encodeURIComponent(token)}`, {
      redirect: 'manual',
      headers: {
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
      }
    })
    expect(pairRes.status).toBe(302)
    expect(pairRes.headers.get('location')).toBe('/')
    const setCookie = pairRes.headers.get('set-cookie') || ''
    expect(setCookie).toContain('dw_mobile_session=')
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    const cookieHeader = setCookie.split(';')[0]

    // Second use of the same token must fail.
    const replayRes = await fetch(`${baseUrl}/pair?token=${encodeURIComponent(token)}`, {
      redirect: 'manual'
    })
    expect(replayRes.status).toBe(401)

    // Missing custom header on POST must fail with 403 (CSRF protection).
    const csrfBlocked = await fetch(`${baseUrl}/mobile-api/request`, {
      method: 'POST',
      headers: {
        cookie: cookieHeader,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ path: '/api/health', method: 'GET' })
    })
    expect(csrfBlocked.status).toBe(403)

    // Authenticated request succeeds.
    const authReq = await fetch(`${baseUrl}/mobile-api/request`, {
      method: 'POST',
      headers: {
        cookie: cookieHeader,
        'content-type': 'application/json',
        'x-delivery-mobile-client': '1'
      },
      body: JSON.stringify({ path: '/api/workspace-todos', method: 'GET' })
    })
    expect(authReq.status).toBe(200)
    const json = (await authReq.json()) as { ok: boolean; data: { echoedPath: string } }
    expect(json.ok).toBe(true)
    expect(json.data.echoedPath).toBe('/api/workspace-todos')

    // Device appears in paired list and revoking immediately blocks subsequent calls.
    const statusPaired = await server.getStatus()
    expect(statusPaired.devices).toHaveLength(1)
    expect(statusPaired.devices[0].label).toBe('iPhone · Safari')

    await server.revokeDevice(statusPaired.devices[0].id)
    const afterRevoke = await fetch(`${baseUrl}/mobile-api/status`, {
      headers: { cookie: cookieHeader }
    })
    expect(afterRevoke.status).toBe(401)
  })

  it('serves only mobile-delivery.html and /assets/* while blocking desktop index.html and traversal', async () => {
    const { baseUrl } = await setupServer()

    const rootRes = await fetch(`${baseUrl}/`)
    expect(rootRes.status).toBe(200)
    expect(await rootRes.text()).toContain('MOBILE OK')

    const assetRes = await fetch(`${baseUrl}/assets/app.js`)
    expect(assetRes.status).toBe(200)
    expect(await assetRes.text()).toContain('console.log')

    const desktopIndex = await fetch(`${baseUrl}/index.html`)
    expect(desktopIndex.status).toBe(404)

    const traversal = await fetch(`${baseUrl}/assets/%2e%2e/index.html`)
    expect(traversal.status).toBe(404)

    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`)
    expect(manifestRes.status).toBe(200)
    const manifest = (await manifestRes.json()) as { display: string }
    expect(manifest.display).toBe('standalone')
  })

  it('normalizes named SSE frames into DeliverySseEvent JSON and revokes on logout', async () => {
    const upstream = http.createServer((req, res) => {
      if (req.url?.startsWith('/api/workspace/events')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        res.write('event: workspace_changed\ndata: {"seq":42}\n\n')
        res.end()
        return
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()))
    const upstreamAddr = upstream.address()
    const upstreamPort = typeof upstreamAddr === 'object' && upstreamAddr ? upstreamAddr.port : 0

    try {
      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-mobile-sse-'))
      tempDirs.push(tempDir)
      const bridge = createMockBridge()
      bridge.getActiveBaseUrl = async () => `http://127.0.0.1:${upstreamPort}`

      const server = new DeliveryMobileWebServer({
        stateFilePath: path.join(tempDir, 'state.json'),
        portOverride: 0,
        bridge
      })
      servers.push(server)
      const started = await server.start()
      const baseUrl = `http://127.0.0.1:${started.port}`

      const pairRes = await fetch(
        `${baseUrl}/pair?token=${encodeURIComponent(started.activeOffer!.token)}`,
        { redirect: 'manual' }
      )
      const cookieHeader = (pairRes.headers.get('set-cookie') || '').split(';')[0]

      const sseRes = await fetch(`${baseUrl}/mobile-api/events/workspace`, {
        headers: { cookie: cookieHeader }
      })
      expect(sseRes.status).toBe(200)
      const sseText = await sseRes.text()
      const dataLine = sseText.split('\n').find((line) => line.startsWith('data: '))
      expect(dataLine).toBeTruthy()
      const parsed = JSON.parse(dataLine!.slice(6)) as {
        stream: string
        event: string
        data: { seq: number }
      }
      expect(parsed.stream).toBe('workspace')
      expect(parsed.event).toBe('workspace_changed')
      expect(parsed.data.seq).toBe(42)

      const logoutRes = await fetch(`${baseUrl}/mobile-auth/logout`, {
        method: 'POST',
        headers: { cookie: cookieHeader, 'x-delivery-mobile-client': '1' }
      })
      expect(logoutRes.status).toBe(200)
      expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0')

      const authAfterLogout = await fetch(`${baseUrl}/mobile-auth/status`, {
        headers: { cookie: cookieHeader }
      })
      expect(authAfterLogout.status).toBe(401)
    } finally {
      await new Promise<void>((resolve) => upstream.close(() => resolve()))
    }
  })

  it('supports full public HTTPS/custom-port URLs and reverse-proxy headers', async () => {
    const { server, baseUrl } = await setupServer()

    const httpsStatus = await server.setPreferredHost('https://delivery.example.com/some/path')
    expect(httpsStatus.baseUrl).toBe('https://delivery.example.com')
    expect(
      httpsStatus.activeOffer?.url.startsWith('https://delivery.example.com/pair?token=')
    ).toBe(true)

    const customPortStatus = await server.setPreferredHost('http://47.99.1.2:15298/')
    expect(customPortStatus.baseUrl).toBe('http://47.99.1.2:15298')
    expect(customPortStatus.activeOffer?.port).toBe(15298)

    const token = customPortStatus.activeOffer!.token
    const pairRes = await fetch(`${baseUrl}/pair?token=${encodeURIComponent(token)}`, {
      redirect: 'manual',
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-for': '203.0.113.77, 10.0.0.1',
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'
      }
    })
    expect(pairRes.status).toBe(302)
    expect(pairRes.headers.get('set-cookie')).toContain('Secure')

    const pairedStatus = await server.getStatus()
    expect(pairedStatus.devices[0].remoteAddress).toBe('203.0.113.77')
  })
})
