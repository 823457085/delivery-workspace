import React, { useEffect, useState } from 'react'
import { Copy, Globe, Plug, PlugZap, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type {
  DeliveryMobileWebStatus,
  DeliveryMobileWebTunnelConfig
} from '../../../../../../shared/delivery/delivery-ipc-types'
import {
  startDeliveryMobileWebTunnel,
  stopDeliveryMobileWebTunnel
} from '../../lib/delivery-client'
import { DeliveryStatusPill } from '../../components/DeliveryPrimitives'

function buildProxySnippets(
  config: DeliveryMobileWebTunnelConfig,
  localPort: number
): {
  nginx: string
  caddy: string
  frpc: string
} {
  let domain = 'delivery.your-domain.com'
  if (config.publicUrl) {
    try {
      domain = new URL(config.publicUrl).hostname
    } catch {
      // Keep placeholder.
    }
  }
  const remotePort = config.remotePort || 5298
  const nginx = `server {
  listen 443 ssl http2;
  server_name ${domain};

  # ssl_certificate /etc/letsencrypt/live/${domain}/fullchain.pem;
  # ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:${remotePort};
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
  }
}`
  const caddy = `${domain} {
  reverse_proxy 127.0.0.1:${remotePort} {
    flush_interval -1
  }
}`
  const frpc = `serverAddr = "你的服务器IP"
serverPort = 7000

[[proxies]]
name = "delivery-mobile-web"
type = "tcp"
localIP = "127.0.0.1"
localPort = ${localPort}
remotePort = ${remotePort}`
  return { nginx, caddy, frpc }
}

export function DeliveryMobileWebTunnelSection({
  status,
  onStatusChange
}: {
  status: DeliveryMobileWebStatus
  onStatusChange: (next: DeliveryMobileWebStatus) => void
}): React.JSX.Element {
  const tunnel = status.tunnel
  const [sshTarget, setSshTarget] = useState(tunnel.config.sshTarget)
  const [sshPort, setSshPort] = useState(String(tunnel.config.sshPort || 22))
  const [remotePort, setRemotePort] = useState(String(tunnel.config.remotePort || 5298))
  const [remoteBindHost, setRemoteBindHost] = useState<'127.0.0.1' | '0.0.0.0'>(
    tunnel.config.remoteBindHost
  )
  const [publicUrl, setPublicUrl] = useState(tunnel.config.publicUrl)
  const [identityFile, setIdentityFile] = useState(tunnel.config.identityFile)
  const [busy, setBusy] = useState(false)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    if (hydrated) {
      return
    }
    setSshTarget(tunnel.config.sshTarget)
    setSshPort(String(tunnel.config.sshPort || 22))
    setRemotePort(String(tunnel.config.remotePort || 5298))
    setRemoteBindHost(tunnel.config.remoteBindHost)
    setPublicUrl(tunnel.config.publicUrl)
    setIdentityFile(tunnel.config.identityFile)
    setHydrated(true)
  }, [hydrated, tunnel.config])

  const buildPayload = (): DeliveryMobileWebTunnelConfig => ({
    sshTarget: sshTarget.trim(),
    sshPort: Number(sshPort) || 22,
    identityFile: identityFile.trim(),
    remoteBindHost,
    remotePort: Number(remotePort) || 5298,
    publicUrl: publicUrl.trim()
  })

  const handleStart = async (): Promise<void> => {
    if (!sshTarget.trim()) {
      toast.error('请先填写服务器 SSH 目标（例如 root@你的服务器IP）')
      return
    }
    setBusy(true)
    try {
      const next = await startDeliveryMobileWebTunnel(buildPayload())
      onStatusChange(next)
      if (next.tunnel.state === 'connected') {
        toast.success('SSH 反向隧道已连通，二维码已自动更新')
      } else if (next.tunnel.lastError) {
        toast.error(next.tunnel.lastError)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '启动隧道失败')
    } finally {
      setBusy(false)
    }
  }

  const handleStop = async (): Promise<void> => {
    setBusy(true)
    try {
      const next = await stopDeliveryMobileWebTunnel()
      onStatusChange(next)
      toast.success('已断开 SSH 反向隧道')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '断开隧道失败')
    } finally {
      setBusy(false)
    }
  }

  const copySnippet = async (kind: 'nginx' | 'caddy' | 'frpc', label: string): Promise<void> => {
    const snippets = buildProxySnippets(buildPayload(), status.port ?? 5298)
    try {
      await navigator.clipboard.writeText(snippets[kind])
      toast.success(`已复制 ${label} 配置模板`)
    } catch {
      toast.error('复制失败')
    }
  }

  const pillTone =
    tunnel.state === 'connected'
      ? 'success'
      : tunnel.state === 'error'
        ? 'danger'
        : tunnel.state === 'connecting'
          ? 'warning'
          : 'neutral'
  const pillLabel =
    tunnel.state === 'connected'
      ? `隧道已连通${tunnel.reconnectCount > 0 ? `（重连 ${tunnel.reconnectCount} 次）` : ''}`
      : tunnel.state === 'connecting'
        ? '隧道连接中...'
        : tunnel.state === 'error'
          ? '连接异常'
          : '未开启'

  const active = tunnel.state === 'connected' || tunnel.state === 'connecting'

  return (
    <details
      open={active || tunnel.state === 'error'}
      className="rounded-xl border border-border/80 bg-background/45"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 select-none">
        <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
          <Globe className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">跨网公网访问（自有服务器 SSH 反向隧道 / 反向代理）</span>
        </div>
        <DeliveryStatusPill label={pillLabel} tone={pillTone} />
      </summary>

      <div className="flex flex-col gap-3 border-t border-border/70 px-3.5 py-3">
        <p className="text-2xs leading-relaxed text-muted-foreground">
          通过本机免密 SSH 把本地交付台端口（:{status.port ?? 5298}
          ）映射到你自己的公网服务器；手机走 4G/5G 或任意 Wi-Fi 均可扫码直连，断网自动重连。
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <div className="mb-1 text-2xs text-muted-foreground">服务器 SSH 目标</div>
            <Input
              value={sshTarget}
              onChange={(event) => setSshTarget(event.target.value)}
              placeholder="root@你的服务器IP 或 ~/.ssh/config 别名"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
          <div>
            <div className="mb-1 text-2xs text-muted-foreground">SSH 端口</div>
            <Input
              value={sshPort}
              onChange={(event) => setSshPort(event.target.value)}
              placeholder="22"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <div className="mb-1 text-2xs text-muted-foreground">服务器映射端口</div>
            <Input
              value={remotePort}
              onChange={(event) => setRemotePort(event.target.value)}
              placeholder="5298"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <div className="mb-1 text-2xs text-muted-foreground">
              公网域名 / URL（配好 Nginx/Caddy HTTPS 后填写，二维码会自动指向该地址）
            </div>
            <Input
              value={publicUrl}
              onChange={(event) => setPublicUrl(event.target.value)}
              placeholder="https://delivery.your-domain.com（选填）"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-2xs text-muted-foreground">服务器监听方式</div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setRemoteBindHost('127.0.0.1')}
                className={`flex-1 rounded-md border px-2 py-1.5 text-left text-2xs transition-colors ${
                  remoteBindHost === '127.0.0.1'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background/60 text-muted-foreground'
                }`}
              >
                <div className="font-medium">127.0.0.1（推荐）</div>
                <div className="text-3xs opacity-80">配 Nginx / Caddy HTTPS 反代</div>
              </button>
              <button
                type="button"
                onClick={() => setRemoteBindHost('0.0.0.0')}
                className={`flex-1 rounded-md border px-2 py-1.5 text-left text-2xs transition-colors ${
                  remoteBindHost === '0.0.0.0'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border bg-background/60 text-muted-foreground'
                }`}
              >
                <div className="font-medium">0.0.0.0（直连端口）</div>
                <div className="text-3xs opacity-80">需 sshd 开启 GatewayPorts</div>
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 text-2xs text-muted-foreground">SSH 私钥路径（可选）</div>
            <Input
              value={identityFile}
              onChange={(event) => setIdentityFile(event.target.value)}
              placeholder="留空自动使用本机 ~/.ssh / ssh-agent"
              className="h-8 font-mono text-xs md:text-xs"
            />
          </div>
        </div>

        {tunnel.lastError ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-2xs text-destructive">
            <div>{tunnel.lastError}</div>
            {tunnel.recentLogs.length > 0 ? (
              <div className="mt-1 font-mono text-3xs opacity-85">
                {tunnel.recentLogs.slice(-3).join(' | ')}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-2xs"
              onClick={() => void copySnippet('caddy', 'Caddy（自动 HTTPS）')}
            >
              <Copy className="size-3" />
              复制 Caddy 配置
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-2xs"
              onClick={() => void copySnippet('nginx', 'Nginx（HTTPS + SSE）')}
            >
              <Copy className="size-3" />
              复制 Nginx 配置
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-2xs"
              onClick={() => void copySnippet('frpc', 'frpc.toml')}
            >
              <Terminal className="size-3" />
              复制 FRP 配置
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {active ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-2xs"
                disabled={busy}
                onClick={() => void handleStop()}
              >
                <Plug className="size-3.5" />
                断开隧道
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={busy}
              onClick={() => void handleStart()}
            >
              <PlugZap className="size-3.5" />
              {busy ? '连接中...' : active ? '保存并重连' : '保存并启动隧道'}
            </Button>
          </div>
        </div>
      </div>
    </details>
  )
}
