import React, { useCallback, useEffect, useState } from 'react'
import { Blocks, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { deliveryGet, deliveryMutate } from '../lib/delivery-client'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import {
  IntegrationConfigModal,
  type IntegrationPluginItem
} from './plugins/IntegrationConfigModal'

type CustomPlugin = {
  manifest: {
    id: string
    name: string
    version: string
    description?: string
  }
  enabled?: boolean
  state?: string
  error?: string
  grants?: string[]
}

export function CustomPluginsView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [integrations, setIntegrations] = useState<IntegrationPluginItem[]>([])
  const [customPlugins, setCustomPlugins] = useState<CustomPlugin[]>([])
  const [editingPlugin, setEditingPlugin] = useState<IntegrationPluginItem | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const [intRes, customRes] = await Promise.allSettled([
      deliveryGet<{ plugins?: IntegrationPluginItem[] }>('/api/plugins'),
      deliveryGet<{ plugins?: CustomPlugin[] }>('/api/custom-plugins')
    ])
    if (intRes.status === 'fulfilled') {
      setIntegrations(intRes.value.plugins ?? [])
    } else {
      toast.error('读取业务集成列表失败')
    }
    if (customRes.status === 'fulfilled') {
      setCustomPlugins(customRes.value.plugins ?? [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  const handleToggleIntegration = async (plugin: IntegrationPluginItem): Promise<void> => {
    try {
      await deliveryMutate(`/api/plugins/${encodeURIComponent(plugin.id)}/state`, {
        body: { enabled: !plugin.enabled },
        confirmed: true
      })
      toast.success(`${plugin.name} 已${plugin.enabled ? '停用' : '启用'}`)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '切换插件状态失败')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="自定义插件与集成市场"
        subtitle={`管理 Delivery ${integrations.length} 项核心业务集成与 ${customPlugins.length} 个自定义应用插件`}
        onRefresh={() => void load()}
        refreshing={loading}
      />
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-5xl flex-col gap-5">
          <DeliverySectionCard title="核心业务集成配置与开关" meta={`${integrations.length}`}>
            <div className="divide-y divide-border/70">
              {integrations.map((plugin) => (
                <div
                  key={plugin.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-accent/35"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <Blocks className="size-3.5 text-muted-foreground" />
                    <span className="text-[13px] font-medium text-foreground">{plugin.name}</span>
                    <span className="font-mono text-3xs text-muted-foreground">{plugin.id}</span>
                    {plugin.local ? (
                      <DeliveryStatusPill label="本机内置" tone="neutral" />
                    ) : (
                      <DeliveryStatusPill
                        label={plugin.configured ? '已配置' : '待配置'}
                        tone={plugin.configured ? 'success' : 'warning'}
                      />
                    )}
                    {plugin.restartRequired ? (
                      <DeliveryStatusPill label="需重启生效" tone="warning" />
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {!plugin.local ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 text-2xs"
                        onClick={() => setEditingPlugin(plugin)}
                      >
                        <Settings2 className="size-3.5" />
                        配置与测试
                      </Button>
                    ) : null}
                    <Switch
                      checked={plugin.enabled}
                      onCheckedChange={() => void handleToggleIntegration(plugin)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </DeliverySectionCard>

          <DeliverySectionCard title="已安装自定义应用插件" meta={`${customPlugins.length}`}>
            {customPlugins.length === 0 ? (
              <DeliveryEmpty title="尚未安装自定义应用插件" />
            ) : (
              <div className="divide-y divide-border/70">
                {customPlugins.map((plugin) => (
                  <div key={plugin.manifest.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-foreground">
                        {plugin.manifest.name}
                      </span>
                      <span className="font-mono text-3xs text-muted-foreground">
                        v{plugin.manifest.version}
                      </span>
                      <DeliveryStatusPill
                        label={plugin.state || (plugin.enabled ? '已启用' : '已停用')}
                        tone={plugin.error ? 'danger' : plugin.enabled ? 'success' : 'neutral'}
                      />
                    </div>
                    {plugin.manifest.description ? (
                      <p className="mt-1 text-2xs text-muted-foreground">
                        {plugin.manifest.description}
                      </p>
                    ) : null}
                    {plugin.error ? (
                      <p className="mt-1 font-mono text-3xs text-destructive">{plugin.error}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </DeliverySectionCard>
        </div>
      </div>

      {editingPlugin ? (
        <IntegrationConfigModal
          plugin={editingPlugin}
          onClose={() => setEditingPlugin(null)}
          onSaved={load}
        />
      ) : null}
    </div>
  )
}
