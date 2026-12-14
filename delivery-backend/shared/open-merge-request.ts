/** Delivery 与研发交付 Web 之间的同页 MR 导航。 */

export function isInAppMergeRequestPath(pathname: string): boolean {
  return (
    pathname === '/mrs' ||
    pathname.startsWith('/mrs/') ||
    pathname === '/repo/mrs' ||
    pathname.startsWith('/repo/mrs/')
  )
}

function isLocalDevHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

function resolveWorkbenchOrigin(configuredOrigin: string | undefined, page: URL): string | null {
  if (!configuredOrigin?.trim())
    return isLocalDevHost(page.hostname) ? 'http://localhost:3200' : null
  try {
    const target = new URL(configuredOrigin)
    if (
      target.username ||
      target.password ||
      target.pathname !== '/' ||
      target.search ||
      target.hash
    )
      return null
    if (
      target.protocol !== 'https:' &&
      !(target.protocol === 'http:' && isLocalDevHost(target.hostname))
    )
      return null
    return target.origin
  } catch {
    return null
  }
}

export function resolveInAppMergeRequestLocation(
  url: string,
  base = 'http://localhost/',
  configuredOrigin?: string
): string | null {
  try {
    const raw = url.trim()
    if (!raw || raw.startsWith('//') || raw.includes('\\')) return null
    const page = new URL(base)
    const parsed = new URL(raw, page)
    if (!isInAppMergeRequestPath(parsed.pathname) || parsed.username || parsed.password) return null
    const suffix = parsed.pathname + parsed.search + parsed.hash
    if (parsed.origin === page.origin) return suffix
    const nebula = resolveWorkbenchOrigin(configuredOrigin, page)
    const knownLocalPort =
      !configuredOrigin?.trim() &&
      isLocalDevHost(page.hostname) &&
      isLocalDevHost(parsed.hostname) &&
      parsed.protocol === 'http:' &&
      parsed.port === '3200'
    return parsed.origin === nebula || knownLocalPort ? parsed.origin + suffix : null
  } catch {
    return null
  }
}

export function resolveCodeupWorkbenchLocation(
  rawUrl: string,
  configuredOrigin?: string,
  pageHref = 'http://localhost/'
): string | null {
  try {
    const raw = rawUrl.trim()
    const pathText = raw.split(/[?#]/, 1)[0] ?? ''
    if (pathText.includes('\\') || /\/(?:\.|%2e){1,2}(?=\/|$)/i.test(pathText)) return null
    const upstream = new URL(raw)
    if (upstream.origin !== 'https://codeup.aliyun.com' || upstream.username || upstream.password)
      return null
    const segments = upstream.pathname.replace(/\/$/, '').slice(1).split('/')
    const iid = segments.pop() ?? ''
    if (
      segments.length < 3 ||
      !/^[1-9]\d*$/.test(iid) ||
      !Number.isSafeInteger(Number(iid)) ||
      !['change', 'merge_request', 'merge_requests'].includes(segments.pop() ?? '')
    )
      return null
    if (
      segments.some((segment) => {
        const value = decodeURIComponent(segment)
        return !value || value === '.' || value === '..' || /[\/\\\x00-\x1f\x7f]/.test(value)
      })
    )
      return null
    const origin = resolveWorkbenchOrigin(configuredOrigin, new URL(pageHref))
    if (!origin) return null
    const target = new URL('/mrs', origin)
    target.searchParams.set('codeupUrl', upstream.origin + upstream.pathname)
    return target.href
  } catch {
    return null
  }
}

export function openMergeRequestLink(
  url: string,
  openExternal: (href: string) => void,
  configuredOrigin?: string
): 'in-app' | 'external' | 'unavailable' {
  if (typeof window !== 'undefined') {
    const page = window.location.href
    const location =
      resolveInAppMergeRequestLocation(url, page, configuredOrigin) ||
      resolveCodeupWorkbenchLocation(url, configuredOrigin, page)
    if (location) {
      const target = location.startsWith('/')
        ? resolveWorkbenchOrigin(configuredOrigin, new URL(page))
        : null
      window.location.assign(target ? new URL(location, target).href : location)
      return 'in-app'
    }
  }
  try {
    const upstream = new URL(url)
    if (
      upstream.protocol !== 'https:' ||
      upstream.username ||
      upstream.password ||
      upstream.origin === 'https://codeup.aliyun.com'
    )
      return 'unavailable'
    openExternal(upstream.href)
    return 'external'
  } catch {
    return 'unavailable'
  }
}
