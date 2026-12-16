import React, { useCallback, useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Power,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { encodePairingQrDataUrl } from '@/lib/remote-pairing/pairing-qr-data-url'
import type { DeliveryMobileWebStatus } from '../../../../../../shared/delivery/delivery-ipc-types'
import {
  createDeliveryMobileWebPairingOffer,
  getDeliveryMobileWebStatus,
  revokeDeliveryMobileWebDevice,
  setDeliveryMobileWebPreferredHost,
  startDeliveryMobileWeb,
  stopDeliveryMobileWeb
} from '../../lib/delivery-client'
import { DeliverySectionCard, DeliveryStatusPill } from '../../components/DeliveryPrimitives'
import { DeliveryMobileWebTunnelSection } from './DeliveryMobileWebTunnelSection'

function formatShortTime(iso: string): string {
  const date = iso ? new Date(iso) : null
  if (!date || Number.isNaN(date.getTime())) {
    return '—'
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatCountdown(expiresAt: string | undefined, nowMs: number): string {
  if (!expiresAt) {
    return ''
  }
  const remainingSec = Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs) / 1000))
  if (remainingSec <= 0) {
    return '已过期，请刷新二维码'
  }
  return `剩余 ${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')} 有效（单次扫码后自动失效）`
}

export function DeliveryMobileWebCard({
  compact = false
}: {
  compact?: boolean
}): React.JSX.Element | null {
  const [status, setStatus] = useState<DeliveryMobileWebStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [customHost, setCustomHost] = useState('')
  const [copied, setCopied] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const refreshStatus = useCallback(async () => {
    try {
      const next = await getDeliveryMobileWebStatus()
      setStatus(next)
      if (next?.preferredHost) {
        setCustomHost(next.preferredHost)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  const activeOfferUrl = status?.activeOffer?.url ?? ''
  const activeOfferExpiresAt = status?.activeOffer?.expiresAt

  useEffect(() => {
    let cancelled = false
    if (!activeOfferUrl) {
      setQrDataUrl(null)
      return
    }
    void encodePairingQrDataUrl(activeOfferUrl).then((res) => {
      if (!cancelled) {
        setQrDataUrl(res.qrDataUrl)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeOfferUrl])

  useEffect(() => {
    if (!status?.running) {
      return
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
      void getDeliveryMobileWebStatus().then((next) => {
        if (next) {
          setStatus(next)
        }
      })
    }, 4000)
    return () => window.clearInterval(timer)
  }, [status?.running])

  const handleToggleRunning = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = status?.running ? await stopDeliveryMobileWeb() : await startDeliveryMobileWeb()
      setStatus(next)
      if (next.running) {
        toast.success(`手机端交付台已开启（端口 :${next.port}）`)
      } else {
        toast.success('手机端交付台已停止')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '切换状态失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRefreshQr = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = await createDeliveryMobileWebPairingOffer()
      setStatus(next)
      setNowMs(Date.now())
      toast.success('已生成新的一次性扫码二维码')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '生成二维码失败')
    } finally {
      setBusy(false)
    }
  }

  const handleSelectHost = async (host: string): Promise<void> => {
    setBusy(true)
    try {
      const next = await setDeliveryMobileWebPreferredHost(host)
      setStatus(next)
      setCustomHost(next.preferredHost)
      setNowMs(Date.now())
      toast.success(`已切换手机访问地址为 ${next.selectedHost}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '切换地址失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (deviceId: string, label: string): Promise<void> => {
    setBusy(true)
    try {
      const next = await revokeDeliveryMobileWebDevice(deviceId)
      setStatus(next)
      toast.success(`已移除设备「${label}」`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '移除设备失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCopyUrl = async (): Promise<void> => {
    const targetUrl = activeOfferUrl || status?.baseUrl
    if (!targetUrl) {
      return
    }
    try {
      await navigator.clipboard.writeText(targetUrl)
      setCopied(true)
      toast.success('已复制手机配对链接')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('复制失败')
    }
  }

  if (!loading && !status) {
    return null
  }

  const pillLabel = status?.running ? `运行中 :${status.port}` : '未开启'
  const offerExpired =
    Boolean(activeOfferExpiresAt) && Date.parse(activeOfferExpiresAt || '') <= nowMs

  return (
    <DeliverySectionCard
      title="Delivery 手机交付台（Web / PWA 扫码直连）"
      meta={compact ? '支持局域网与自有服务器公网' : '局域网 / Tailscale / 公网隧道'}
      actions={
        <div className="flex items-center gap-2">
          <DeliveryStatusPill label={pillLabel} tone={status?.running ? 'success' : 'neutral'} />
          <Button
            type="button"
            size="sm"
            variant={status?.running ? 'outline' : 'default'}
            className="h-7 gap-1.5 text-2xs"
            disabled={busy || loading}
            onClick={() => void handleToggleRunning()}
          >
            <Power className="size-3.5" />
            {status?.running ? '停止服务' : '开启手机访问'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          在手机浏览器（Safari / Chrome）中直接查看和操作指挥台、团队群聊、云效/Jenkins
          部署、企业微信汇报、Jira、接口中心与端口监控；支持添加到手机主屏幕以全屏 App 体验运行。
        </p>

        {status?.error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {status.error}
          </div>
        ) : null}

        {status?.running && !status.staticBundleReady ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-300">
            未检测到已构建的移动端页面（out/renderer/mobile-delivery.html），请先完成一次前端构建。
          </div>
        ) : null}

        {status?.running ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex shrink-0 flex-col items-center gap-2 rounded-xl border border-border bg-background/70 p-3">
              {qrDataUrl && !offerExpired ? (
                <img
                  src={qrDataUrl}
                  alt="Delivery 手机配对二维码"
                  className="size-40 rounded-lg bg-white p-1.5"
                />
              ) : (
                <div className="flex size-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border text-center text-2xs text-muted-foreground">
                  <QrCode className="size-6 opacity-60" />
                  <span>{offerExpired ? '二维码已过期' : '点击下方生成二维码'}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-2xs"
                  disabled={busy}
                  onClick={() => void handleRefreshQr()}
                >
                  <RefreshCw className="size-3" />
                  刷新二维码
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2 text-2xs"
                  disabled={!activeOfferUrl}
                  onClick={() => void handleCopyUrl()}
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copied ? '已复制' : '复制链接'}
                </Button>
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <Wifi className="size-3.5 text-muted-foreground" />
                  手机访问地址（支持局域网 / Tailscale / 自有服务器公网 HTTPS 域名）
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(status.hosts ?? []).map((host) => {
                    const selected = status.selectedHost === host.address
                    return (
                      <button
                        key={host.address}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSelectHost(host.address)}
                        className={`rounded-md border px-2 py-1 font-mono text-2xs transition-colors ${
                          selected
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {host.label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    value={customHost}
                    onChange={(event) => setCustomHost(event.target.value)}
                    placeholder="https://delivery.你的域名.com 或 http://服务器IP:端口（留空自动）"
                    className="h-8 flex-1 font-mono text-xs md:text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 shrink-0 text-2xs"
                    disabled={busy}
                    onClick={() => void handleSelectHost(customHost)}
                  >
                    应用地址
                  </Button>
                  {status.preferredHost ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 shrink-0 px-2 text-2xs text-muted-foreground"
                      disabled={busy}
                      onClick={() => void handleSelectHost('')}
                    >
                      自动
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-background/50 px-3 py-2 text-2xs text-muted-foreground">
                <div className="font-mono text-foreground">{status.baseUrl}</div>
                {activeOfferExpiresAt ? (
                  <div className="mt-0.5">{formatCountdown(activeOfferExpiresAt, nowMs)}</div>
                ) : null}
                <div className="mt-1 flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="size-3 shrink-0" />
                  未扫码配对的设备访问所有接口均返回 401，并可随时在下表一键吊销。
                </div>
              </div>

              <div className="text-2xs leading-relaxed text-muted-foreground">
                安装到桌面：iPhone 用 Safari 打开后点底部分享 →「添加到主屏幕」；Android 用 Chrome
                点右上角菜单 →「添加到主屏幕」。
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-background/40 px-3.5 py-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <Smartphone className="size-4 shrink-0" />
              <span>默认关闭以保证本机静默；开启后可随时用手机扫码访问全部交付功能。</span>
            </div>
          </div>
        )}

        {status ? (
          <DeliveryMobileWebTunnelSection
            status={status}
            onStatusChange={(next) => {
              setStatus(next)
              setNowMs(Date.now())
            }}
          />
        ) : null}

        <div className="border-t border-border pt-3">
          <div className="mb-2 flex items-center justify-between text-xs font-medium text-foreground">
            <span>已配对的手机浏览器（{status?.devices.length ?? 0}）</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 gap-1 px-2 text-2xs text-muted-foreground"
              onClick={() => void refreshStatus()}
            >
              <RefreshCw className="size-3" />
              刷新
            </Button>
          </div>
          {status && status.devices.length > 0 ? (
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border/80 bg-background/50">
              {status.devices.map((device) => (
                <div
                  key={device.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{device.label}</div>
                    <div className="truncate font-mono text-2xs text-muted-foreground">
                      {device.remoteAddress || 'LAN'} · 配对 {formatShortTime(device.pairedAt)} ·
                      最近活跃 {formatShortTime(device.lastSeenAt)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 shrink-0 gap-1 px-2 text-2xs text-destructive hover:text-destructive"
                    disabled={busy}
                    onClick={() => void handleRevoke(device.id, device.label)}
                  >
                    <Trash2 className="size-3" />
                    移除
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-2xs text-muted-foreground">
              暂无已配对设备。开启服务后用手机扫描上方二维码即可免密接入。
            </div>
          )}
        </div>
      </div>
    </DeliverySectionCard>
  )
}
