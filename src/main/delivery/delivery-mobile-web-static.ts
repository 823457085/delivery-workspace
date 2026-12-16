import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import path from 'node:path'

const STATIC_MIME_TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.ico', 'image/x-icon']
])

export const MOBILE_WEB_MANIFEST_JSON = JSON.stringify(
  {
    name: 'Delivery Workspace',
    short_name: '交付工作台',
    description: 'Delivery Workspace 移动端交付与协作台',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#09090b',
    theme_color: '#09090b',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable'
      }
    ]
  },
  null,
  2
)

export const MOBILE_WEB_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="28" fill="#09090B"/>
  <rect x="10" y="10" width="108" height="108" rx="22" stroke="#27272A" stroke-width="2"/>
  <path d="M36 38h28c16.569 0 30 11.64 30 26S80.569 90 64 90H36V38z" stroke="#38BDF8" stroke-width="10" stroke-linejoin="round"/>
  <circle cx="63" cy="64" r="9" fill="#38BDF8"/>
</svg>`

export async function resolveMobileStaticRoot(explicitRoot?: string): Promise<string | null> {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || ''
  const candidates = [
    ...(explicitRoot ? [explicitRoot] : []),
    path.resolve(__dirname, '../renderer'),
    path.resolve(__dirname, '../../renderer'),
    path.join(process.cwd(), 'out', 'renderer'),
    ...(resourcesPath ? [path.join(resourcesPath, 'studio', 'out', 'renderer')] : [])
  ]
  for (const dir of candidates) {
    try {
      const stat = await fs.stat(path.join(dir, 'mobile-delivery.html'))
      if (stat.isFile()) {
        return dir
      }
    } catch {
      // Try next candidate.
    }
  }
  return null
}

export async function serveMobileStaticAsset(options: {
  staticRoot: string | null
  pathname: string
  method: string
  response: ServerResponse
  onMissingBundle: () => void
}): Promise<void> {
  const { staticRoot, pathname, method, response, onMissingBundle } = options
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' })
    response.end()
    return
  }
  if (!staticRoot) {
    onMissingBundle()
    return
  }

  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    response.writeHead(400)
    response.end()
    return
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').includes('..')) {
    response.writeHead(404)
    response.end()
    return
  }

  const normalized = path.posix.normalize(decoded)
  if (normalized !== decoded) {
    response.writeHead(404)
    response.end()
    return
  }

  let relativeTarget: string | null = null
  if (normalized === '/' || normalized === '/mobile-delivery.html') {
    relativeTarget = 'mobile-delivery.html'
  } else if (normalized.startsWith('/assets/')) {
    relativeTarget = normalized.slice(1)
  }
  if (!relativeTarget) {
    response.writeHead(404)
    response.end()
    return
  }

  try {
    const realRoot = await fs.realpath(staticRoot)
    const candidate = path.resolve(realRoot, relativeTarget)
    const realFile = await fs.realpath(candidate)
    const allowedHtml = path.join(realRoot, 'mobile-delivery.html')
    const allowedAssetsPrefix = `${path.join(realRoot, 'assets')}${path.sep}`
    if (realFile !== allowedHtml && !realFile.startsWith(allowedAssetsPrefix)) {
      response.writeHead(404)
      response.end()
      return
    }
    const stat = await fs.stat(realFile)
    if (!stat.isFile()) {
      response.writeHead(404)
      response.end()
      return
    }
    const contentType =
      STATIC_MIME_TYPES.get(path.extname(realFile).toLowerCase()) ?? 'application/octet-stream'
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': String(stat.size),
      'Cache-Control':
        relativeTarget === 'mobile-delivery.html'
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=31536000, immutable'
    })
    if (method === 'HEAD') {
      response.end()
      return
    }
    const stream = createReadStream(realFile)
    const stop = (): void => {
      stream.destroy()
    }
    response.once('close', stop)
    response.once('error', stop)
    stream.on('error', () => {
      if (!response.destroyed) {
        response.destroy()
      }
    })
    stream.pipe(response)
  } catch {
    if (!response.headersSent && !response.destroyed) {
      response.writeHead(404)
      response.end()
    }
  }
}
