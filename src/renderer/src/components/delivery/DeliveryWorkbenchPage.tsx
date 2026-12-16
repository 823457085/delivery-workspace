import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Layers, Play, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import { RailPage } from '@/components/rail-page/RailPage'
import { selectAppRailVisible } from '@/components/app-rail/app-rail-layout'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import {
  getDeliveryStatus,
  startDeliveryBackend,
  subscribeDeliveryStream
} from './lib/delivery-client'
import { DELIVERY_MODULES, DELIVERY_MODULE_GROUPS } from './lib/delivery-modules'
import {
  bootstrapOrcaWorkspacesFromDelivery,
  openOrcaNativeSessions,
  openUnifiedTeamChat
} from './lib/orca-bridge'
import { DeliveryCommandDialog } from './components/DeliveryCommandDialog'
import { TodayView } from './views/TodayView'
import { PersonalAgentView } from './views/PersonalAgentView'
import { TeamChatView } from './views/TeamChatView'
import { TasksDeliveryHubView } from './views/TasksDeliveryHubView'
import { ProjectsGitView } from './views/ProjectsGitView'
import { DeploymentsView } from './views/DeploymentsView'
import { InterfaceCenterView } from './views/InterfaceCenterView'
import { OpsKnowledgeHubView } from './views/OpsKnowledgeHubView'
import { SettingsGovernanceHubView } from './views/SettingsGovernanceHubView'
import type {
  DeliveryConnectionStatus,
  DeliveryModuleId
} from '../../../../shared/delivery/delivery-ipc-types'

export default function DeliveryWorkbenchPage(): React.JSX.Element {
  const activeModule = useAppStore((s) => s.deliveryModule)
  const setDeliveryModule = useAppStore((s) => s.setDeliveryModule)
  const appRailVisible = useAppStore(selectAppRailVisible)
  const personalAgent = activeModule === 'personal-agent'

  const [status, setStatus] = useState<DeliveryConnectionStatus | null>(null)
  const [starting, setStarting] = useState(false)
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [liveTick, setLiveTick] = useState(0)

  const refreshStatus = useCallback(async () => {
    const next = await getDeliveryStatus(true)
    setStatus(next)
  }, [])

  useEffect(() => {
    if (!personalAgent) {
      void refreshStatus()
    }
  }, [refreshStatus, personalAgent])

  // Subscribe to real-time Delivery backend SSE events so views update without manual reload.
  useEffect(() => {
    if (personalAgent || !status?.connected) {
      return
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    const bump = (): void => {
      if (timer) {
        return
      }
      timer = setTimeout(() => {
        timer = null
        setLiveTick((t) => t + 1)
      }, 600)
    }
    // /api/workspace/events already multiplexes agent-runtimes, team-tasks, and workflow streams.
    const offWorkspace = subscribeDeliveryStream('workspace', bump)
    void bootstrapOrcaWorkspacesFromDelivery()
    return () => {
      offWorkspace()
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [status?.connected, personalAgent])

  // Fast keyboard workflow inside Delivery Studio: Cmd/Ctrl+J for palette, [ to collapse nav.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey
      if (mod && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        setCommandOpen((prev) => !prev)
        return
      }
      const target = event.target as HTMLElement | null
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (!inInput && !mod && event.key === '[' && !appRailVisible) {
        event.preventDefault()
        setNavCollapsed((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [appRailVisible])

  const handleStartBackend = async (): Promise<void> => {
    setStarting(true)
    try {
      const next = await startDeliveryBackend()
      setStatus(next)
      if (next.connected) {
        toast.success(`Delivery 后端已启动：${next.baseUrl}`)
        setLiveTick((t) => t + 1)
      } else {
        toast.error(next.error || '未能启动本地 Delivery 后端')
      }
    } finally {
      setStarting(false)
    }
  }

  const mainGroups = useMemo(
    () =>
      DELIVERY_MODULE_GROUPS.filter((g) => g.id !== 'governance').map((group) => ({
        ...group,
        items: DELIVERY_MODULES.filter((mod) => mod.group === group.id && mod.id !== 'team-chat')
      })),
    []
  )
  const settingsModule = useMemo(
    () => DELIVERY_MODULES.find((mod) => mod.id === 'delivery-settings') ?? null,
    []
  )

  const handleSelectModule = useCallback(
    (id: DeliveryModuleId) => {
      if (id === 'team-chat') {
        openUnifiedTeamChat()
        return
      }
      setDeliveryModule(id)
    },
    [setDeliveryModule]
  )

  const renderModule = (): React.JSX.Element => {
    switch (activeModule) {
      case 'personal-agent':
        return <PersonalAgentView />
      case 'today':
        return <TodayView liveTick={liveTick} onNavigate={handleSelectModule} />
      case 'team-chat':
        return <TeamChatView liveTick={liveTick} />
      case 'tasks-hub':
        return <TasksDeliveryHubView liveTick={liveTick} />
      case 'projects':
        return <ProjectsGitView liveTick={liveTick} />
      case 'deployments':
        return <DeploymentsView liveTick={liveTick} />
      case 'interfaces':
        return <InterfaceCenterView liveTick={liveTick} />
      case 'ops-knowledge':
        return <OpsKnowledgeHubView liveTick={liveTick} />
      case 'delivery-settings':
        return (
          <SettingsGovernanceHubView
            status={status}
            onStatusChange={setStatus}
            liveTick={liveTick}
          />
        )
      default:
        return <TodayView liveTick={liveTick} onNavigate={handleSelectModule} />
    }
  }

  return (
    <RailPage className="flex-row">
      {/* When the left AppRail is visible, all Delivery modules live directly in AppRail for a clean single-rail layout. */}
      {!appRailVisible ? (
        <aside
          className={cn(
            'flex shrink-0 flex-col border-r border-border bg-sidebar/50 transition-[width] duration-150',
            navCollapsed ? 'w-[52px]' : 'w-[224px]'
          )}
        >
          <div className="flex h-[52px] shrink-0 items-center justify-between gap-1.5 border-b border-border px-2.5">
            {!navCollapsed ? (
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    status?.connected ? 'bg-emerald-500' : 'bg-amber-500'
                  )}
                />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold tracking-tight text-foreground">
                    Delivery Workspace
                  </p>
                  <p className="truncate font-mono text-3xs text-muted-foreground">
                    {status?.connected
                      ? status.managedByApp
                        ? `内置引擎 :${status.port}`
                        : `外部服务 :${status.port}`
                      : '内置引擎启动中...'}
                  </p>
                </div>
              </div>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setNavCollapsed((v) => !v)}
              title={navCollapsed ? '展开模块导航 ([)' : '收起模块导航 ([)'}
            >
              {navCollapsed ? (
                <ChevronRight className="size-3.5" />
              ) : (
                <ChevronLeft className="size-3.5" />
              )}
            </Button>
          </div>

          {/* Quick Search + Back to Orca Worktrees */}
          <div className="flex flex-col gap-1 border-b border-border p-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-7 w-full items-center gap-2 rounded-md bg-accent/60 px-2 text-2xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="快速跳转模块 (⌘J)"
            >
              <Search className="size-3.5 shrink-0" />
              {!navCollapsed ? (
                <>
                  <span className="flex-1 truncate text-left">快速跳转...</span>
                  <span className="font-mono text-3xs opacity-70">⌘J</span>
                </>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => void openOrcaNativeSessions()}
              className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-2xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="进入统一 AI 协作空间（单聊会话 / 团队群聊 / 项目）"
            >
              <Layers className="size-3.5 shrink-0" />
              {!navCollapsed ? <span className="truncate">会话 · 群聊 · 项目</span> : null}
            </button>
          </div>

          <nav className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-2 py-2.5">
            <div className="flex flex-col gap-4">
              {mainGroups.map((group) => (
                <div key={group.id} className="flex flex-col gap-0.5">
                  {!navCollapsed ? (
                    <div className="px-2 pb-1 text-3xs font-semibold uppercase tracking-wider text-muted-foreground/80">
                      {group.label}
                    </div>
                  ) : null}
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const active = activeModule === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectModule(item.id)}
                        title={navCollapsed ? item.label : undefined}
                        data-current={active ? 'true' : undefined}
                        className={cn(
                          'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors',
                          active
                            ? 'bg-accent font-medium text-accent-foreground'
                            : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
                          navCollapsed && 'justify-center px-0'
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" />
                        {!navCollapsed ? <span className="truncate">{item.shortLabel}</span> : null}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </nav>
          {settingsModule ? (
            <div className="shrink-0 border-t border-border p-2">
              <button
                type="button"
                onClick={() => handleSelectModule(settingsModule.id)}
                title={navCollapsed ? settingsModule.label : undefined}
                data-current={activeModule === settingsModule.id ? 'true' : undefined}
                className={cn(
                  'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors',
                  activeModule === settingsModule.id
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/55 hover:text-foreground',
                  navCollapsed && 'justify-center px-0'
                )}
              >
                <settingsModule.icon className="size-3.5 shrink-0" />
                {!navCollapsed ? (
                  <span className="truncate">{settingsModule.shortLabel}</span>
                ) : null}
              </button>
            </div>
          ) : null}
        </aside>
      ) : null}

      {/* Main Flush Delivery Surface */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
        {!personalAgent && status && !status.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-5 py-2 text-2xs">
            <span className="text-muted-foreground">
              {status.error || '未检测到运行中的本地 Delivery 后端服务'}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 gap-1 px-2 text-3xs"
                onClick={() => void refreshStatus()}
              >
                <RefreshCw className="size-3" />
                重新探测
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-6 gap-1 px-2.5 text-3xs"
                disabled={starting}
                onClick={() => void handleStartBackend()}
              >
                <Play className="size-3" />
                {starting ? '启动中...' : '一键启动 Delivery 后端'}
              </Button>
            </div>
          </div>
        ) : null}

        {renderModule()}
      </div>

      <DeliveryCommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
      />
    </RailPage>
  )
}
