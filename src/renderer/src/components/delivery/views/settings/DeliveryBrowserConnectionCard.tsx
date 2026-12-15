import React, { useCallback, useEffect, useState } from 'react'
import { Chrome, Globe, Import, Loader2, MousePointerClick, Settings2, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { BrowserDataImportDialog } from '@/components/browser-pane/import/BrowserDataImportDialog'
import { BROWSER_USE_SETTINGS_TARGET_ID } from '@/components/settings/browser/use/browser-use-search'
import {
  ensureBrowserUseImportProfile,
  selectBrowserUseImportTarget
} from '@/components/settings/browser/use/browser-use-import-target'
import {
  GLOBAL_AGENT_SKILL_SOURCE_KINDS,
  useInstalledAgentSkill
} from '@/hooks/skills/discovery/useInstalledAgentSkills'
import { useActiveProjectSkillRuntime } from '@/hooks/skills/runtime/useActiveProjectSkillRuntime'
import { BROWSER_USE_ENABLED_STORAGE_KEY } from '@/lib/browser/browser-use-setup-state'
import { translateBrowserSessionProfileLabel } from '@/lib/browser/profiles/browser-session-profile-label'
import { ORCA_CLI_SKILL_NAME } from '@/lib/skills/installation/agent-feature-skill-names'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { useShallow } from '@/store/shallow'
import { BROWSER_FAMILY_LABELS } from '../../../../../../shared/browser/browser-family-labels'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import {
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'

export type LegacyBrowserConnectionState = {
  phase?: string
  message?: string
  toolAvailable?: boolean
  chromeAvailable?: boolean
  debuggingEnabled?: boolean
  connectionVerified?: boolean
  browserVersion?: string
  reuseEnabled?: boolean
}

export function DeliveryBrowserConnectionCard({
  legacyBrowser,
  busyChrome,
  onChromeAction
}: {
  legacyBrowser: LegacyBrowserConnectionState | null
  busyChrome: boolean
  onChromeAction: (action: 'connect' | 'disconnect' | 'open-settings') => Promise<void>
}): React.JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const browserSessionProfiles = useAppStore((s) => s.browserSessionProfiles)
  const browserSessionImportState = useAppStore((s) => s.browserSessionImportState)
  const target = useAppStore(
    useShallow((s) => selectBrowserUseImportTarget(s, LOCAL_EXECUTION_HOST_ID))
  )
  const skillRuntime = useActiveProjectSkillRuntime(LOCAL_EXECUTION_HOST_ID)
  const browserUseEnabled = settings?.agentBrowserUseEnabled !== false
  const [importProfileId, setImportProfileId] = useState<string | null>(null)
  const [preparingImport, setPreparingImport] = useState(false)

  useEffect(() => {
    if (!browserUseEnabled) {
      return
    }
    void appStoreActions.fetchBrowserSessionProfiles()
  }, [browserUseEnabled])

  const { installed: skillInstalled, loading: skillLoading } = useInstalledAgentSkill(
    ORCA_CLI_SKILL_NAME,
    {
      enabled: browserUseEnabled,
      runtimeTarget: skillRuntime.discoveryRuntimeTarget,
      discoveryTarget: skillRuntime.discoveryTarget,
      sourceKinds: GLOBAL_AGENT_SKILL_SOURCE_KINDS
    }
  )

  const targetProfile = target.profileId
    ? browserSessionProfiles.find((profile) => profile.id === target.profileId)
    : undefined
  const cookiesImported = Boolean(targetProfile?.source)
  const targetProfileLabel = translateBrowserSessionProfileLabel(target.label, target.profileId)
  const sourceLabel = targetProfile?.source
    ? `${BROWSER_FAMILY_LABELS[targetProfile.source.browserFamily] ?? targetProfile.source.browserFamily}${targetProfile.source.profileName ? ` (${targetProfile.source.profileName})` : ''}`
    : null
  const isImporting =
    target.profileId !== null &&
    browserSessionImportState?.profileId === target.profileId &&
    browserSessionImportState.status === 'importing'
  const busyImport = preparingImport || isImporting

  const ready = browserUseEnabled && skillInstalled && cookiesImported

  const openNativeBrowserSettings = useCallback((): void => {
    const { openSettingsTarget, openSettingsPage } = useAppStore.getState()
    openSettingsTarget({
      pane: 'browser',
      repoId: null,
      sectionId: BROWSER_USE_SETTINGS_TARGET_ID
    })
    openSettingsPage()
  }, [])

  const openComputerUseSettings = useCallback((): void => {
    const { openSettingsTarget, openSettingsPage } = useAppStore.getState()
    openSettingsTarget({
      pane: 'computer-use',
      repoId: null
    })
    openSettingsPage()
  }, [])

  const handleEnableBrowserUse = useCallback((): void => {
    void appStoreActions.updateSettings({ agentBrowserUseEnabled: true })
    localStorage.setItem(BROWSER_USE_ENABLED_STORAGE_KEY, '1')
    useAppStore.getState().recordFeatureInteraction('agent-browser-setup')
    toast.success('已开启应用内置浏览器（Agent Browser Use）')
  }, [])

  const handleOpenCookieImport = useCallback(async (): Promise<void> => {
    if (!browserUseEnabled) {
      handleEnableBrowserUse()
    }
    setPreparingImport(true)
    try {
      const profileId = await ensureBrowserUseImportProfile(
        useAppStore.getState,
        useAppStore.subscribe,
        LOCAL_EXECUTION_HOST_ID
      )
      if (profileId) {
        setImportProfileId(profileId)
      } else {
        toast.error(`无法准备浏览器配置「${targetProfileLabel}」，请重试`)
      }
    } catch {
      toast.error(`无法准备浏览器配置「${targetProfileLabel}」，请重试`)
    } finally {
      setPreparingImport(false)
    }
  }, [browserUseEnabled, handleEnableBrowserUse, targetProfileLabel])

  return (
    <DeliverySectionCard
      title="Agent 浏览器与登录态（推荐内置浏览器）"
      actions={
        <DeliveryStatusPill
          label={
            !browserUseEnabled
              ? '已关闭'
              : ready
                ? '已就绪'
                : cookiesImported || skillInstalled
                  ? '待完善'
                  : '待配置'
          }
          tone={ready ? 'success' : browserUseEnabled ? 'active' : 'neutral'}
        />
      }
    >
      <DeliveryKeyValueRow
        label="推荐方式"
        value="应用内置浏览器 + 导入 Chrome/Edge Cookie（全 Agent 通用，无需开 Chrome 调试端口）"
      />
      <DeliveryKeyValueRow
        label="内置浏览器状态"
        value={browserUseEnabled ? `已开启 · 目标配置 ${targetProfileLabel}` : '已关闭'}
      />
      <DeliveryKeyValueRow
        label="Browser Use 技能"
        value={
          !browserUseEnabled
            ? '需先开启内置浏览器'
            : skillLoading
              ? '检测中...'
              : skillInstalled
                ? '已安装（orca-cli）'
                : '未安装（点下方「配置内置浏览器」一键安装）'
        }
      />
      <DeliveryKeyValueRow
        label="登录态（Cookie）"
        value={
          cookiesImported && sourceLabel
            ? `已导入 · ${sourceLabel}`
            : '尚未导入（可直接导入日常 Chrome / Edge 登录态）'
        }
      />

      <div className="flex flex-col gap-3 border-t border-border p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" size="toolbar" onClick={openComputerUseSettings}>
            <MousePointerClick className="size-3.5" />
            外部 Chrome（Computer Use）
          </Button>
          <Button
            type="button"
            variant="outline"
            size="toolbar"
            onClick={openNativeBrowserSettings}
          >
            <Globe className="size-3.5" />
            配置内置浏览器
          </Button>
          {!browserUseEnabled ? (
            <Button type="button" size="toolbar" onClick={handleEnableBrowserUse}>
              <Globe className="size-3.5" />
              开启内置浏览器
            </Button>
          ) : (
            <Button
              type="button"
              variant={cookiesImported ? 'secondary' : 'default'}
              size="toolbar"
              disabled={busyImport}
              onClick={() => void handleOpenCookieImport()}
            >
              {busyImport ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Import className="size-3.5" />
              )}
              {cookiesImported ? '重新导入 Chrome Cookie' : '导入 Chrome Cookie'}
            </Button>
          )}
        </div>

        <details className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-2xs">
          <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
            高级选项：旧版 Delivery 后端 Codex 复用日常 Chrome（仅旧后台任务，可选）
          </summary>
          <div className="mt-2.5 flex flex-col gap-2 border-t border-border/60 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">连接状态</span>
              <span className="text-right text-foreground">
                {legacyBrowser?.connectionVerified
                  ? '已复用连接'
                  : legacyBrowser?.message || legacyBrowser?.phase || '未连接'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">本机环境</span>
              <span className="font-mono text-foreground">
                Chrome{' '}
                {legacyBrowser?.browserVersion ||
                  (legacyBrowser?.chromeAvailable ? '可用' : '未检测')}{' '}
                · agent-browser {legacyBrowser?.toolAvailable ? '已就绪' : '未检测'}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={busyChrome}
                onClick={() => void onChromeAction('open-settings')}
              >
                <Settings2 className="size-3" />
                打开调试设置
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={busyChrome}
                onClick={() => void onChromeAction('disconnect')}
              >
                <Unplug className="size-3" />
                断开
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={busyChrome}
                onClick={() => void onChromeAction('connect')}
              >
                <Chrome className="size-3" />
                建立复用连接
              </Button>
            </div>
          </div>
        </details>
      </div>

      <BrowserDataImportDialog
        open={importProfileId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setImportProfileId(null)
            void appStoreActions.fetchBrowserSessionProfiles()
          }
        }}
        profileId={importProfileId ?? 'default'}
        destinationRoute={{ kind: 'local' }}
      />
    </DeliverySectionCard>
  )
}
