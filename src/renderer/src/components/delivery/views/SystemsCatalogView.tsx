import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Compass,
  Copy,
  ExternalLink,
  GitBranch,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { deliveryGet, deliveryMutate, openDeliveryExternalUrl } from '../lib/delivery-client'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import {
  AddSystemProjectModal,
  SystemAccountsModal,
  type SystemAccountItem
} from './systems/SystemCatalogModals'

type SystemEnv = {
  id: string
  name: string
  branch?: string
  url?: string
  pipeline?: string
  notes?: string
  accounts?: { id: string; hasUsername?: boolean; hasPassword?: boolean; origin?: string }[]
}

type CatalogSystem = {
  id: string
  name: string
  region: string
  repository?: string
  source?: { title?: string; url?: string }
  environments?: SystemEnv[]
}

type SystemsResponse = {
  syncedAt?: string
  systems?: CatalogSystem[]
  localSystems?: CatalogSystem[]
}

export function SystemsCatalogView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [systems, setSystems] = useState<CatalogSystem[]>([])
  const [syncedAt, setSyncedAt] = useState('')
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('全部')
  const [addOpen, setAddOpen] = useState(false)
  const [savingAdd, setSavingAdd] = useState(false)
  const [accountModal, setAccountModal] = useState<{
    envId: string
    title: string
    accounts: SystemAccountItem[]
    revision?: string
  } | null>(null)
  const [savingAccounts, setSavingAccounts] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<SystemsResponse>('/api/systems')
      const merged = [...(res.systems ?? []), ...(res.localSystems ?? [])]
      setSystems(merged)
      setSyncedAt(res.syncedAt || '')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取系统导航失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleSyncConfluence = async (): Promise<void> => {
    setSyncing(true)
    try {
      await deliveryMutate('/api/systems/sync', { body: {}, confirmed: true })
      toast.success('已从 Confluence 同步系统与环境清单')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '同步 Confluence 失败')
    } finally {
      setSyncing(false)
    }
  }

  const handleOpenAccounts = async (sysName: string, env: SystemEnv): Promise<void> => {
    try {
      const res = await deliveryMutate<{ accounts?: SystemAccountItem[]; revision?: string }>(
        '/api/systems/accounts/read',
        { body: { environmentId: env.id }, confirmed: true }
      )
      setAccountModal({
        envId: env.id,
        title: `${sysName} · ${env.name}`,
        accounts: res.accounts ?? [],
        revision: res.revision
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取测试账号失败')
    }
  }

  const handleSaveAccounts = async (next: SystemAccountItem[]): Promise<void> => {
    if (!accountModal) {
      return
    }
    setSavingAccounts(true)
    try {
      await deliveryMutate('/api/systems/accounts/save', {
        body: {
          environmentId: accountModal.envId,
          accounts: next.map(({ id, username, password }) => ({
            ...(id ? { id } : {}),
            username,
            password
          })),
          ...(accountModal.revision ? { expectedRevision: accountModal.revision } : {})
        },
        confirmed: true
      })
      setAccountModal(null)
      toast.success('测试账号已保存')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存账号失败')
    } finally {
      setSavingAccounts(false)
    }
  }

  const handleRemoveSystem = async (sys: CatalogSystem): Promise<void> => {
    if (!window.confirm(`确认移除 / 隐藏系统「${sys.name}」？`)) {
      return
    }
    try {
      await deliveryMutate('/api/systems/projects/remove', {
        body: { systemId: sys.id },
        confirmed: true
      })
      toast.success('已移除系统')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '移除系统失败')
    }
  }

  const copyText = async (value: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`已复制${label}`)
    } catch {
      toast.error('剪贴板写入失败')
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return systems.filter((sys) => {
      if (region !== '全部' && sys.region !== region) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        sys.name.toLowerCase().includes(q) ||
        (sys.repository || '').toLowerCase().includes(q) ||
        (sys.environments ?? []).some(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            (e.url || '').toLowerCase().includes(q) ||
            (e.branch || '').toLowerCase().includes(q)
        )
      )
    })
  }, [query, region, systems])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="系统导航与环境清单"
        subtitle={`共收录 ${systems.length} 个业务系统（含本地与 Confluence 同步）${syncedAt ? ` · 上次同步 ${new Date(syncedAt).toLocaleString('zh-CN')}` : ''}`}
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={syncing}
              onClick={() => void handleSyncConfluence()}
            >
              <RefreshCw className={cn('size-3', syncing && 'animate-spin')} />
              {syncing ? '同步中...' : '同步 Confluence'}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => setAddOpen(true)}
            >
              <Plus className="size-3.5" />
              新增系统
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2">
        <div className="flex items-center gap-1">
          {['全部', '海外', '国内', '其他'].map((r) => {
            const count =
              r === '全部' ? systems.length : systems.filter((s) => s.region === r).length
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRegion(r)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-2xs font-medium',
                  region === r
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50'
                )}
              >
                {r} ({count})
              </button>
            )
          })}
        </div>
        <div className="relative w-[240px]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜系统名、域名、分支..."
            className="h-7 pl-8 text-2xs md:text-2xs"
          />
        </div>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        {loading && systems.length === 0 ? (
          <DeliveryEmpty loading title="加载系统环境清单..." />
        ) : filtered.length === 0 ? (
          <DeliveryEmpty title="没有匹配的系统" />
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {filtered.map((sys) => (
              <DeliverySectionCard
                key={sys.id}
                title={sys.name}
                meta={sys.region}
                actions={
                  <div className="flex items-center gap-1">
                    {sys.source?.url ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 gap-1 px-2 text-3xs"
                        onClick={() => void openDeliveryExternalUrl(sys.source!.url!)}
                      >
                        <Compass className="size-3" />
                        来源文档
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="移除或隐藏系统"
                      onClick={() => void handleRemoveSystem(sys)}
                    >
                      <Trash2 className="size-3 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                }
              >
                <div className="divide-y divide-border/70">
                  {(sys.environments ?? []).map((env) => (
                    <div
                      key={env.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-accent/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <DeliveryStatusPill label={env.name} />
                          {env.branch ? (
                            <span className="inline-flex items-center gap-1 font-mono text-3xs text-muted-foreground">
                              <GitBranch className="size-3" />
                              {env.branch}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleOpenAccounts(sys.name, env)}
                            className="inline-flex items-center gap-1 rounded border border-border/70 px-1.5 py-0.5 font-mono text-3xs text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <KeyRound className="size-2.5" />
                            {env.accounts?.length ? `${env.accounts.length} 个账号` : '配置账号'}
                          </button>
                        </div>
                        {env.url ? (
                          <p className="mt-1 truncate font-mono text-3xs text-muted-foreground">
                            {env.url}
                          </p>
                        ) : null}
                        {env.notes ? (
                          <p className="mt-0.5 truncate text-3xs text-muted-foreground/80">
                            {env.notes}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {env.url ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              title="复制环境地址"
                              onClick={() => void copyText(env.url!, '环境地址')}
                            >
                              <Copy className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 shrink-0 gap-1 text-2xs"
                              onClick={() => void openDeliveryExternalUrl(env.url!)}
                            >
                              <ExternalLink className="size-3" />
                              打开
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </DeliverySectionCard>
            ))}
          </div>
        )}
      </div>

      {accountModal ? (
        <SystemAccountsModal
          title={accountModal.title}
          accounts={accountModal.accounts}
          saving={savingAccounts}
          onClose={() => setAccountModal(null)}
          onSave={(next) => void handleSaveAccounts(next)}
        />
      ) : null}

      {addOpen ? (
        <AddSystemProjectModal
          saving={savingAdd}
          onClose={() => setAddOpen(false)}
          onSubmit={async (row) => {
            setSavingAdd(true)
            try {
              await deliveryMutate('/api/systems/projects/save', {
                body: { rows: [row] },
                confirmed: true
              })
              setAddOpen(false)
              toast.success('已保存系统环境')
              await load()
            } catch (error) {
              toast.error(error instanceof Error ? error.message : '保存系统失败')
            } finally {
              setSavingAdd(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}
