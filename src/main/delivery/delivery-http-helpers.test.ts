import { describe, expect, it } from 'vitest'
import { proxyDeliveryHttp, validateDeliveryApiPath } from './delivery-http-helpers'

describe('delivery-http-helpers', () => {
  it('allows double-dot sequences inside query parameters such as git ranges', () => {
    const path = '/api/projects/git/diff?range=main..HEAD&file=src/a.ts'
    expect(validateDeliveryApiPath(path)).toBe(path)
  })

  it('rejects raw and percent-encoded path traversal segments in pathname', () => {
    expect(() => validateDeliveryApiPath('/api/projects/../secret')).toThrow()
    expect(() => validateDeliveryApiPath('/api/projects/%2e%2e/secret')).toThrow()
    expect(() => validateDeliveryApiPath('/other/endpoint')).toThrow()
  })

  it('returns structured error result instead of throwing on invalid path', async () => {
    const res = await proxyDeliveryHttp('http://127.0.0.1:5299', {
      path: '/api/../etc/passwd'
    })
    expect(res.ok).toBe(false)
    expect(res.status).toBe(0)
    expect(res.error).toContain('Invalid Delivery API path')
  })
})
