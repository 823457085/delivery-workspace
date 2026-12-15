import React, { useEffect, useState } from 'react'
import { Play, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { T3Select } from '@/components/ui/T3Select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { deliveryMutate } from '../../lib/delivery-client'
import { DeliverySectionCard } from '../../components/DeliveryPrimitives'

export type ApiDebugField = { name: string; value: string; enabled: boolean }
export type ApiDebugResult = {
  method: string
  url: string
  status: number
  statusText: string
  headers: { name: string; value: string }[]
  body: string
  bodyEncoding: 'utf8' | 'base64'
  durationMs: number
  sizeBytes: number
  truncated: boolean
}

export type ApiOperationDetail = {
  key: string
  method: string
  path: string
  summary: string
  description: string
  tags: string[]
  deprecated: boolean
  parameters?: {
    name?: string
    in?: string
    required?: boolean
    description?: string
    schema?: unknown
  }[]
  requestBody?: unknown
  responses?: Record<string, unknown>
  servers?: { url?: string; description?: string }[]
}

export function InterfaceDebuggerPane({
  projectId,
  operation,
  detail
}: {
  projectId: string
  operation: { key: string; method: string; path: string }
  detail: ApiOperationDetail | null
}): React.JSX.Element {
  const [baseUrl, setBaseUrl] = useState('')
  const [authKind, setAuthKind] = useState<'none' | 'bearer' | 'basic'>('none')
  const [bearerToken, setBearerToken] = useState('')
  const [basicUser, setBasicUser] = useState('')
  const [basicPass, setBasicPass] = useState('')
  const [bodyKind, setBodyKind] = useState<'none' | 'json' | 'raw'>('none')
  const [bodyText, setBodyText] = useState('{}')
  const [rawContentType, setRawContentType] = useState('text/plain')
  const [pathParams, setPathParams] = useState<ApiDebugField[]>([])
  const [queryParams, setQueryParams] = useState<ApiDebugField[]>([])
  const [headers, setHeaders] = useState<ApiDebugField[]>([])
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<ApiDebugResult | null>(null)
  const [respTab, setRespTab] = useState<'body' | 'headers'>('body')

  useEffect(() => {
    const firstServer = detail?.servers?.find((s) => typeof s?.url === 'string')?.url || ''
    setBaseUrl((prev) => prev || firstServer)
    const params = Array.isArray(detail?.parameters) ? detail.parameters : []
    setPathParams(
      params
        .filter((p) => p?.in === 'path' && p?.name)
        .map((p) => ({ name: p.name!, value: '', enabled: true }))
    )
    setQueryParams(
      params
        .filter((p) => p?.in === 'query' && p?.name)
        .map((p) => ({ name: p.name!, value: '', enabled: Boolean(p.required) }))
    )
    setHeaders(
      params
        .filter((p) => p?.in === 'header' && p?.name)
        .map((p) => ({ name: p.name!, value: '', enabled: Boolean(p.required) }))
    )
    const upper = operation.method.toUpperCase()
    setBodyKind(['POST', 'PUT', 'PATCH'].includes(upper) ? 'json' : 'none')
    setResult(null)
  }, [operation.key, operation.method, detail])

  const handleSend = async (): Promise<void> => {
    if (!baseUrl.trim()) {
      toast.error('请先填写目标 Base URL（如 https://api-test.example.com）')
      return
    }
    setSending(true)
    setResult(null)
    try {
      const auth =
        authKind === 'bearer'
          ? { kind: 'bearer' as const, token: bearerToken }
          : authKind === 'basic'
            ? { kind: 'basic' as const, username: basicUser, password: basicPass }
            : { kind: 'none' as const }
      const body =
        bodyKind === 'json'
          ? { kind: 'json' as const, text: bodyText }
          : bodyKind === 'raw'
            ? { kind: 'raw' as const, text: bodyText, contentType: rawContentType }
            : { kind: 'none' as const }

      const res = await deliveryMutate<ApiDebugResult>(
        `/api/interface-center/projects/${encodeURIComponent(projectId)}/debug`,
        {
          body: {
            operationKey: operation.key,
            baseUrl: baseUrl.trim(),
            pathParameters: pathParams.filter((f) => f.name.trim()),
            queryParameters: queryParams.filter((f) => f.name.trim()),
            headers: headers.filter((f) => f.name.trim()),
            auth,
            body,
            timeoutMs: 30_000
          },
          confirmed: true,
          timeoutMs: 35_000
        }
      )
      setResult(res)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '调试请求失败')
    } finally {
      setSending(false)
    }
  }

  const formatResponseBody = (res: ApiDebugResult): string => {
    if (res.bodyEncoding === 'base64') {
      return `[Binary base64 · ${res.sizeBytes} bytes]`
    }
    try {
      return JSON.stringify(JSON.parse(res.body), null, 2)
    } catch {
      return res.body
    }
  }

  const serverUrls = (detail?.servers ?? []).map((s) => s.url).filter(Boolean) as string[]

  return (
    <DeliverySectionCard title="在线接口调试（严格 OpenAPI 代理）">
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {serverUrls.length > 0 ? (
            <T3Select
              value={serverUrls.includes(baseUrl) ? baseUrl : ''}
              onValueChange={setBaseUrl}
              variant="default"
              placeholder="选择预设环境"
              className="w-[180px]"
              options={serverUrls.map((u) => ({ value: u, label: u }))}
            />
          ) : null}
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="Base URL，如 https://api-test.example.com"
            className="h-8 min-w-[200px] flex-1 rounded-md border border-input bg-transparent px-2.5 font-mono text-xs text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <Button
            type="button"
            size="sm"
            className="h-8 shrink-0 gap-1 text-2xs"
            disabled={sending}
            onClick={() => void handleSend()}
          >
            <Play className="size-3.5" />
            {sending ? '发送中...' : '发送请求'}
          </Button>
        </div>

        <FieldTable title="Path 参数" rows={pathParams} onChange={setPathParams} />
        <FieldTable title="Query 参数" rows={queryParams} onChange={setQueryParams} />
        <FieldTable title="Headers" rows={headers} onChange={setHeaders} />

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
          <span className="text-3xs font-medium text-muted-foreground">鉴权：</span>
          <T3Select
            value={authKind}
            onValueChange={(v) => setAuthKind(v as 'none' | 'bearer' | 'basic')}
            className="w-[120px]"
            options={[
              { value: 'none', label: '无鉴权' },
              { value: 'bearer', label: 'Bearer Token' },
              { value: 'basic', label: 'Basic Auth' }
            ]}
          />
          {authKind === 'bearer' ? (
            <input
              type="password"
              value={bearerToken}
              onChange={(e) => setBearerToken(e.target.value)}
              placeholder="Bearer Token"
              className="h-7 min-w-[180px] flex-1 rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
            />
          ) : authKind === 'basic' ? (
            <>
              <input
                value={basicUser}
                onChange={(e) => setBasicUser(e.target.value)}
                placeholder="Username"
                className="h-7 w-[140px] rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
              />
              <input
                type="password"
                value={basicPass}
                onChange={(e) => setBasicPass(e.target.value)}
                placeholder="Password"
                className="h-7 w-[140px] rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
              />
            </>
          ) : null}
        </div>

        <div className="space-y-2 border-t border-border/60 pt-2.5">
          <div className="flex items-center gap-2">
            <span className="text-3xs font-medium text-muted-foreground">请求体：</span>
            {(['none', 'json', 'raw'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setBodyKind(k)}
                className={cn(
                  'rounded px-2 py-0.5 text-3xs',
                  bodyKind === k ? 'bg-accent text-foreground' : 'text-muted-foreground'
                )}
              >
                {k === 'none' ? '无' : k.toUpperCase()}
              </button>
            ))}
            {bodyKind === 'raw' ? (
              <input
                value={rawContentType}
                onChange={(e) => setRawContentType(e.target.value)}
                placeholder="Content-Type"
                className="h-6 w-[160px] rounded-md border border-input bg-transparent px-2 font-mono text-3xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
              />
            ) : null}
          </div>
          {bodyKind !== 'none' ? (
            <Textarea
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="min-h-[96px] font-mono text-xs md:text-xs"
              placeholder='{"key": "value"}'
            />
          ) : null}
        </div>

        {result ? (
          <div className="space-y-2 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-2xs">
              <div className="flex items-center gap-2 font-mono">
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 font-semibold',
                    result.status >= 200 && result.status < 300
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-destructive/15 text-destructive'
                  )}
                >
                  {result.status} {result.statusText}
                </span>
                <span className="text-muted-foreground">{result.durationMs}ms</span>
                <span className="text-muted-foreground">{result.sizeBytes}B</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRespTab('body')}
                  className={cn(
                    'rounded px-2 py-0.5 text-3xs',
                    respTab === 'body' ? 'bg-accent text-foreground' : 'text-muted-foreground'
                  )}
                >
                  Body
                </button>
                <button
                  type="button"
                  onClick={() => setRespTab('headers')}
                  className={cn(
                    'rounded px-2 py-0.5 text-3xs',
                    respTab === 'headers' ? 'bg-accent text-foreground' : 'text-muted-foreground'
                  )}
                >
                  Headers ({result.headers.length})
                </button>
              </div>
            </div>
            {respTab === 'body' ? (
              <pre className="scrollbar-sleek max-h-[320px] overflow-auto rounded-md border border-border bg-background p-3 font-mono text-2xs text-foreground">
                {formatResponseBody(result)}
              </pre>
            ) : (
              <div className="scrollbar-sleek max-h-[240px] divide-y divide-border/60 overflow-y-auto rounded-md border border-border bg-background font-mono text-3xs">
                {result.headers.map((h, i) => (
                  <div key={`${h.name}-${i}`} className="flex gap-2 px-3 py-1.5">
                    <span className="w-[160px] shrink-0 text-muted-foreground">{h.name}</span>
                    <span className="min-w-0 flex-1 break-all text-foreground">{h.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </DeliverySectionCard>
  )
}

function FieldTable({
  title,
  rows,
  onChange
}: {
  title: string
  rows: ApiDebugField[]
  onChange: (next: ApiDebugField[]) => void
}): React.JSX.Element {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-3xs font-medium text-muted-foreground">
          {title} ({rows.length})
        </span>
        <button
          type="button"
          onClick={() => onChange([...rows, { name: '', value: '', enabled: true }])}
          className="inline-flex items-center gap-0.5 text-3xs text-muted-foreground hover:text-foreground"
        >
          <Plus className="size-3" />
          添加
        </button>
      </div>
      {rows.map((row, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, enabled: e.target.checked } : r)))
            }
            className="size-3 accent-foreground"
          />
          <input
            value={row.name}
            placeholder="名称"
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))
            }
            className="h-7 w-[140px] rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
          />
          <input
            value={row.value}
            placeholder="值"
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
            }
            className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 font-mono text-2xs text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40 dark:bg-input/30"
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, i) => i !== idx))}
            className="rounded p-1 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      ))}
    </div>
  )
}
