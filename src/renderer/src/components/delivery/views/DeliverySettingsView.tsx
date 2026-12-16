import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Play, RefreshCw, Server } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  deliveryGet,
  deliveryMutate,
  setDeliveryConfig,
  startDeliveryBackend
} from '../lib/delivery-client'
import { isDeliveryMobileWebClient } from '../lib/mobile-delivery-runtime'
import { bootstrapOrcaWorkspacesFromDelivery } from '../lib/orca-bridge'
import {
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import type { LegacyBrowserConnectionState } from './settings/DeliveryBrowserConnectionCard'
import { DeliveryGovernanceCards } from './settings/DeliveryGovernanceCards'
import type { DeliveryConnectionStatus } from '../../../../../shared/delivery/delivery-ipc-types'

const LazyDeliveryBrowserConnectionCard = lazy(() =>
  import('./settings/DeliveryBrowserConnectionCard').then((mod) => ({
    default: mod.DeliveryBrowserConnectionCard
  }))
)

const LazyDeliveryMobileWebCard = lazy(() =>
  import('./settings/DeliveryMobileWebCard').then((mod) => ({
    default: mod.DeliveryMobileWebCard
  }))
)

type ReportsDashboard = {
  settings?: {
    confirmedGroupName?: string
    policies?: { id: string; name: string; enabled: boolean }[]
  }
  scheduler?: { online?: boolean; note?: string }
  history?: { id?: string; policyName?: string; attemptedAt?: string; status?: string }[]
}

type CursorAccountsSnapshot = {
  available?: boolean
  current?: { email?: string; team?: string; label?: string } | null
  accounts?: { name?: string; email?: string; team?: string; displayName?: string }[]
  blockedReason?: string
}

type RuntimeListSnapshot = {
  runtimes?: { provider: string; label: string; version?: string; defaultModel?: string }[]
}

export function DeliverySettingsView({
  status,
  onStatusChange
}: {
  status: DeliveryConnectionStatus | null
  onStatusChange: (next: DeliveryConnectionStatus) => void
}): React.JSX.Element {
  const [baseUrl, setBaseUrl] = useState(status?.mode === 'external' ? status?.baseUrl || '' : '')
  const [savingBridge, setSavingBridge] = useState(false)
  const [starting, setStarting] = useState(false)
  const [browser, setBrowser] = useState<LegacyBrowserConnectionState | null>(null)
  const [reports, setReports] = useState<ReportsDashboard | null>(null)
  const [cursorAccounts, setCursorAccounts] = useState<CursorAccountsSnapshot | null>(null)
  const [runtimes, setRuntimes] = useState<NonNullable<RuntimeListSnapshot['runtimes']>>([])
  const [busyChrome, setBusyChrome] = useState(false)

  useEffect(() => {
    if (status?.mode === 'external' && status.baseUrl) {
      setBaseUrl(status.baseUrl)
    }
  }, [status?.baseUrl, status?.mode])

  const load = useCallback(async () => {
    const [brRes, repRes, curRes, rtRes] = await Promise.allSettled([
      deliveryGet<LegacyBrowserConnectionState>('/api/browser/connection'),
      deliveryGet<ReportsDashboard>('/api/workspace-reports'),
      deliveryGet<CursorAccountsSnapshot>('/api/agent-runtimes/cursor-accounts'),
      deliveryGet<RuntimeListSnapshot>('/api/agent-runtimes/status')
    ])
    if (brRes.status === 'fulfilled') {
      setBrowser(brRes.value)
    }
    if (repRes.status === 'fulfilled') {
      setReports(repRes.value)
    }
    if (curRes.status === 'fulfilled') {
      setCursorAccounts(curRes.value)
    }
    if (rtRes.status === 'fulfilled') {
      setRuntimes(rtRes.value.runtimes ?? [])
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleSwitchMode = async (mode: 'embedded' | 'external'): Promise<void> => {
    setSavingBridge(true)
    try {
      const next = await setDeliveryConfig(
        mode === 'external' ? { mode: 'external', baseUrl: baseUrl.trim() } : { mode: 'embedded' }
      )
      onStatusChange(next)
      toast.success(
        next.connected
          ? mode === 'embedded'
            ? `已切换为应用内置后端（:${next.port}）`
            : `已连接外部后端 ${next.baseUrl}`
          : next.error || '配置已保存（未检测到后端）'
      )
      if (next.connected) {
        await load()
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存配置失败')
    } finally {
      setSavingBridge(false)
    }
  }

  const handleStartBackend = async (): Promise<void> => {
    setStarting(true)
    try {
      const next = await startDeliveryBackend()
      onStatusChange(next)
      if (next.connected) {
        toast.success(`Delivery 后端已就绪：${next.baseUrl}`)
        await load()
      } else {
        toast.error(next.error || '启动失败')
      }
    } finally {
      setStarting(false)
    }
  }

  const handleChromeAction = async (
    action: 'connect' | 'disconnect' | 'open-settings'
  ): Promise<void> => {
    setBusyChrome(true)
    try {
      const res = await deliveryMutate<LegacyBrowserConnectionState>(
        `/api/browser/connection/${action}`,
        { body: {}, confirmed: false }
      )
      setBrowser(res)
      toast.success(
        action === 'connect'
          ? '已发起 Chrome 连接'
          : action === 'disconnect'
            ? '已断开日常 Chrome 连接'
            : '已打开 Chrome 调试设置页'
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Chrome 操作失败')
    } finally {
      setBusyChrome(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="连接与自动化治理"
        subtitle="Delivery 本地引擎托管、Agent 浏览器登录态、定时巡检与周报策略"
        onRefresh={() => void load()}
      />

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          <DeliverySectionCard
            title="内置交付后端引擎（随软件自动启停）"
            actions={
              <DeliveryStatusPill
                label={
                  status?.connected
                    ? status.managedByApp
                      ? `内置引擎运行中 :${status.port}`
                      : `外部服务 :${status.port}`
                    : '未连接'
                }
                tone={status?.connected ? 'success' : 'danger'}
              />
            }
          >
            <DeliveryKeyValueRow
              label="运行模式"
              value={
                status?.mode === 'external'
                  ? `外部后端服务（${status.baseUrl}）`
                  : '应用内置独立运行（无需本机额外启动后端）'
              }
            />
            <DeliveryKeyValueRow label="数据目录" value={status?.dataDir || '—'} mono />
            {!isDeliveryMobileWebClient() ? (
              <div className="flex flex-col gap-3 border-t border-border p-4">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 text-2xs"
                    onClick={() => {
                      void bootstrapOrcaWorkspacesFromDelivery(true).then(() =>
                        toast.success('已同步常用项目与历史会话目录到工作区')
                      )
                    }}
                  >
                    <RefreshCw className="size-3.5" />
                    同步常用项目到工作区
                  </Button>
                  {status?.mode === 'external' ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      disabled={savingBridge}
                      onClick={() => void handleSwitchMode('embedded')}
                    >
                      <Server className="size-3.5" />
                      切回应用内置托管
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 text-2xs"
                      disabled={starting}
                      onClick={() => void handleStartBackend()}
                    >
                      <Play className="size-3.5" />
                      {starting ? '重启中...' : '重启内置后端'}
                    </Button>
                  )}
                </div>

                <details className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-2xs">
                  <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                    高级选项：改连外部后端地址（可选）
                  </summary>
                  <div className="mt-2.5 flex items-center gap-2">
                    <Input
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="http://127.0.0.1:5288"
                      className="h-8 flex-1 font-mono text-xs md:text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 shrink-0 text-2xs"
                      disabled={savingBridge || !baseUrl.trim()}
                      onClick={() => void handleSwitchMode('external')}
                    >
                      连接外部地址
                    </Button>
                  </div>
                </details>
              </div>
            ) : null}
          </DeliverySectionCard>

          {!isDeliveryMobileWebClient() ? (
            <Suspense fallback={null}>
              <LazyDeliveryMobileWebCard />
              <LazyDeliveryBrowserConnectionCard
                legacyBrowser={browser}
                busyChrome={busyChrome}
                onChromeAction={handleChromeAction}
              />
            </Suspense>
          ) : null}

          <DeliverySectionCard title="本机 AI 执行器与账号状态" meta={`${runtimes.length} 个 CLI`}>
            {runtimes.map((rt) => (
              <DeliveryKeyValueRow
                key={rt.provider}
                label={rt.label}
                value={`${rt.version || '已注册'}${rt.defaultModel ? ` · ${rt.defaultModel}` : ''}`}
                mono
              />
            ))}
            {cursorAccounts ? (
              <DeliveryKeyValueRow
                label="Cursor 桌面账号"
                value={
                  cursorAccounts.current?.email
                    ? `${cursorAccounts.current.email}${cursorAccounts.current.team ? ` (${cursorAccounts.current.team})` : ''} · 共 ${cursorAccounts.accounts?.length ?? 0} 个`
                    : `已管理 ${cursorAccounts.accounts?.length ?? 0} 个账号`
                }
                mono
              />
            ) : null}
          </DeliverySectionCard>

          <DeliverySectionCard title="自动化调度与周报汇报">
            <DeliveryKeyValueRow
              label="汇报调度器"
              value={reports?.scheduler?.online ? '在线运行' : reports?.scheduler?.note || '待机'}
            />
            <DeliveryKeyValueRow
              label="目标群名称"
              value={reports?.settings?.confirmedGroupName || '未绑定'}
            />
            <DeliveryKeyValueRow
              label="累计汇报记录"
              value={`${reports?.history?.length ?? 0} 条`}
              mono
            />
            <div className="flex justify-end border-t border-border px-4 py-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-2xs"
                onClick={() => void load()}
              >
                <RefreshCw className="size-3.5" />
                刷新状态
              </Button>
            </div>
          </DeliverySectionCard>

          <DeliveryGovernanceCards />
        </div>
      </div>
    </div>
  )
}
