import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DELIVERY_BROWSER_MCP_NAME,
  isLoopbackWsEndpoint,
  prepareDeliverySessionBrowser,
  resolveDeliveryChromeTaskEndpoint
} from './delivery-session-browser'

const tempDirs: string[] = []

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.rm(dir, { recursive: true, force: true })
  }
})

describe('delivery-session-browser', () => {
  it('validates loopback WebSocket endpoints only', () => {
    expect(isLoopbackWsEndpoint('ws://127.0.0.1:59890/api/browser/connection/session/abc')).toBe(
      true
    )
    expect(isLoopbackWsEndpoint('ws://localhost:9222/devtools/browser/1')).toBe(true)
    expect(isLoopbackWsEndpoint('http://127.0.0.1:9222')).toBe(false)
    expect(isLoopbackWsEndpoint('ws://example.com/cdp')).toBe(false)
    expect(isLoopbackWsEndpoint(null)).toBe(false)
  })

  it('writes an isolated pinned-tab config and returns the delivery_browser stdio MCP server', async () => {
    const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'delivery-session-browser-'))
    tempDirs.push(dataRoot)
    const cdp = 'ws://127.0.0.1:59890/api/browser/connection/session/test-1'

    const prepared = await prepareDeliverySessionBrowser({
      sessionId: 'session-abc',
      dataRoot,
      agentBrowserBin: '/opt/homebrew/bin/agent-browser',
      cdpEndpoint: cdp
    })

    expect(prepared).not.toBeNull()
    expect(prepared!.server).toEqual({
      name: DELIVERY_BROWSER_MCP_NAME,
      command: '/opt/homebrew/bin/agent-browser',
      args: ['mcp', '--tools', 'core,tabs'],
      env: {
        AGENT_BROWSER_CONFIG: prepared!.configPath,
        AGENT_BROWSER_SOCKET_DIR: prepared!.socketDirectory,
        NO_PROXY: '127.0.0.1,localhost,::1',
        no_proxy: '127.0.0.1,localhost,::1'
      }
    })
    expect(prepared!.instructions).toContain('delivery_browser')
    expect(prepared!.instructions).toContain('orca-cli')

    const saved = JSON.parse(await fs.readFile(prepared!.configPath, 'utf8'))
    expect(saved).toMatchObject({
      namespace: 'orca',
      cdp,
      pinTab: true
    })
    expect(saved.session).toMatch(/^dw-[0-9a-f]{24}$/)
  })

  it('returns null when agent-browser or cdp endpoint is unavailable', async () => {
    expect(
      await prepareDeliverySessionBrowser({
        sessionId: 'session-none',
        agentBrowserBin: null,
        cdpEndpoint: 'ws://127.0.0.1:59890/cdp'
      })
    ).toBeNull()

    expect(
      await prepareDeliverySessionBrowser({
        sessionId: 'session-no-cdp',
        agentBrowserBin: '/opt/homebrew/bin/agent-browser',
        cdpEndpoint: null
      })
    ).toBeNull()
  })

  it('discovers a private control.sock and reads /task-endpoint on darwin', async () => {
    if (process.platform !== 'darwin') {
      return
    }
    const uid = process.getuid!()
    const root = await fs.mkdtemp(path.join('/tmp', 'dw-t-'))
    tempDirs.push(root)
    const dir = path.join(root, `delivery-chrome-${uid}-t1`)
    await fs.mkdir(dir, { mode: 0o700 })
    const socketPath = path.join(dir, 'control.sock')
    const endpoint = 'ws://127.0.0.1:59890/api/browser/connection/session/live-test'

    const server = http.createServer((req, res) => {
      if (req.url === '/task-endpoint') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(endpoint))
        return
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>((resolve) => server.listen(socketPath, resolve))
    try {
      const resolved = await resolveDeliveryChromeTaskEndpoint({ socketSearchDir: root, uid })
      expect(resolved).toBe(endpoint)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
