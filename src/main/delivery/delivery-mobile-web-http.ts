import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import type { DeliverySseStreamName } from '../../shared/delivery/delivery-ipc-types'

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024
const DEFAULT_PORT_START = 5298
const DEFAULT_PORT_END = 5318

export async function bindMobileWebHttpServer(options: {
  portOverride?: number
  sockets: Set<Socket>
  onRequest: (request: IncomingMessage, response: ServerResponse) => void
}): Promise<{ server: http.Server; port: number }> {
  const ports =
    options.portOverride !== undefined
      ? [options.portOverride]
      : Array.from(
          { length: DEFAULT_PORT_END - DEFAULT_PORT_START + 1 },
          (_, index) => DEFAULT_PORT_START + index
        )
  let lastError: unknown = null
  for (const candidatePort of ports) {
    try {
      return await new Promise<{ server: http.Server; port: number }>((resolve, reject) => {
        const srv = http.createServer(options.onRequest)
        srv.on('connection', (socket) => {
          options.sockets.add(socket)
          socket.once('close', () => {
            options.sockets.delete(socket)
          })
        })
        const onError = (error: Error): void => {
          srv.close()
          reject(error)
        }
        srv.once('error', onError)
        srv.listen(candidatePort, '0.0.0.0', () => {
          srv.off('error', onError)
          const address = srv.address()
          resolve({
            server: srv,
            port: typeof address === 'object' && address ? address.port : candidatePort
          })
        })
      })
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('无法绑定局域网端口')
}

export const MOBILE_WEB_SSE_PATHS: Record<DeliverySseStreamName, string> = {
  workspace: '/api/workspace/events?agentRuns=summaries',
  'agent-runtimes': '/api/agent-runtimes/events?updates=summaries',
  workflow: '/api/workflow/events'
}

export function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>
): void {
  if (response.destroyed || response.writableEnded) {
    return
  }
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    ...extraHeaders
  })
  response.end(body)
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function sendPairingErrorHtml(
  response: ServerResponse,
  title: string,
  detail: string
): void {
  if (response.destroyed || response.writableEnded) {
    return
  }
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #09090b; color: #f4f4f5; min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; }
    .card { max-width: 360px; width: 100%; border: 1px solid #27272a; background: #18181b; border-radius: 16px; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 18px; }
    p { margin: 0; font-size: 14px; line-height: 1.6; color: #a1a1aa; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(detail)}</p>
  </div>
</body>
</html>`
  const body = Buffer.from(html, 'utf8')
  response.writeHead(401, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store'
  })
  response.end(body)
}

export async function readJsonRequestBody<T = Record<string, unknown>>(
  request: IncomingMessage
): Promise<T> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_JSON_BODY_BYTES) {
      throw new Error('Request payload too large')
    }
    chunks.push(buf)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) {
    return {} as T
  }
  return JSON.parse(raw) as T
}

export async function proxyMobileSseStream(options: {
  stream: DeliverySseStreamName
  resolveBaseUrl: () => Promise<string | null>
  request: IncomingMessage
  response: ServerResponse
  activeControllers: Set<AbortController>
}): Promise<void> {
  const { stream, resolveBaseUrl, request, response, activeControllers } = options
  const baseUrl = await resolveBaseUrl()
  if (!baseUrl) {
    sendJson(response, 503, { error: 'Delivery 后端尚未就绪' })
    return
  }

  const controller = new AbortController()
  activeControllers.add(controller)
  let pingTimer: ReturnType<typeof setTimeout> | null = null

  const cleanup = (): void => {
    if (pingTimer) {
      clearTimeout(pingTimer)
      pingTimer = null
    }
    activeControllers.delete(controller)
    if (!controller.signal.aborted) {
      controller.abort()
    }
  }
  request.once('close', cleanup)
  response.once('close', cleanup)

  const schedulePing = (): void => {
    if (controller.signal.aborted || response.destroyed || response.writableEnded) {
      return
    }
    pingTimer = setTimeout(() => {
      if (controller.signal.aborted || response.destroyed || response.writableEnded) {
        return
      }
      response.write(': ping\n\n')
      schedulePing()
    }, 20_000)
    pingTimer.unref()
  }

  try {
    const parsed = new URL(baseUrl)
    const upstream = await fetch(`${baseUrl}${MOBILE_WEB_SSE_PATHS[stream]}`, {
      method: 'GET',
      headers: {
        Host: parsed.host,
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache'
      },
      signal: controller.signal
    })
    if (!upstream.ok || !upstream.body) {
      sendJson(response, upstream.status || 502, { error: '上游实时事件流暂不可用' })
      return
    }
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    })
    response.write(': connected\n\n')
    schedulePing()

    const reader = upstream.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let currentEvent = 'message'
    let dataLines: string[] = []

    const flushFrame = (): void => {
      if (dataLines.length === 0) {
        currentEvent = 'message'
        return
      }
      const rawData = dataLines.join('\n')
      dataLines = []
      let parsedData: unknown = rawData
      try {
        parsedData = JSON.parse(rawData)
      } catch {
        parsedData = rawData
      }
      const envelope = {
        stream,
        event: currentEvent || 'message',
        data: parsedData,
        receivedAt: new Date().toISOString()
      }
      currentEvent = 'message'
      if (!response.destroyed && !response.writableEnded) {
        response.write(`data: ${JSON.stringify(envelope)}\n\n`)
      }
    }

    while (!controller.signal.aborted && !response.destroyed && !response.writableEnded) {
      const { done, value } = await reader.read()
      if (done) {
        flushFrame()
        break
      }
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line === '') {
          flushFrame()
          continue
        }
        if (line.startsWith(':')) {
          continue
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart())
        }
      }
    }
  } catch {
    // Client closed or upstream restarted.
  } finally {
    cleanup()
    if (!response.destroyed && !response.writableEnded) {
      response.end()
    }
  }
}
