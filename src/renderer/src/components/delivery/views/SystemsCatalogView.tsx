import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Compass, ExternalLink, GitBranch, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { deliveryGet, openDeliveryExternalUrl } from '../lib/delivery-client'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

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

export function SystemsCatalogView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [systems, setSystems] = useState<CatalogSystem[]>([])
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('全部')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await deliveryGet<{ systems?: CatalogSystem[] }>('/api/systems')
      setSystems(res.systems ?? [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取系统导航失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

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
        subtitle={`共收录 ${systems.length} 个业务系统及多环境地址、代码分支与来源文档`}
        onRefresh={() => void load()}
        refreshing={loading}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2">
        <div className="flex items-center gap-1">
          {['全部', '海外', '国内', '其他'].map((r) => (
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
              {r}
            </button>
          ))}
        </div>
        <div className="relative w-[240px]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜系统名、域名、分支..."
            className="h-7 pl-8 text-2xs"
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
                  sys.source?.url ? (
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
                  ) : null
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
                          {env.accounts && env.accounts.length > 0 ? (
                            <span className="font-mono text-3xs text-muted-foreground">
                              {env.accounts.length} 个账号
                            </span>
                          ) : null}
                        </div>
                        {env.url ? (
                          <p className="mt-1 truncate font-mono text-3xs text-muted-foreground">
                            {env.url}
                          </p>
                        ) : null}
                      </div>
                      {env.url ? (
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
                      ) : null}
                    </div>
                  ))}
                </div>
              </DeliverySectionCard>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
