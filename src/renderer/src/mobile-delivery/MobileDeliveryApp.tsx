import React, { useCallback, useEffect, useState } from 'react'
import {
  CalendarRange,
  FolderGit2,
  Grid2x2,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Moon,
  Network,
  QrCode,
  Radio,
  RefreshCw,
  Rocket,
  Settings2,
  Sun,
  Users,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type {
  DeliveryConnectionStatus,
  DeliveryMobileWebDevice,
  DeliveryModuleId
} from '../../../shared/delivery/delivery-ipc-types'
import {
  getDeliveryStatus,
  subscribeDeliveryStream
} from '@/components/delivery/lib/delivery-client'
import { registerMobileDeliveryNavigator } from '@/components/delivery/lib/mobile-delivery-runtime'
import {
  refreshTeamDashboard,
  selectTeamRoom,
  startNewTeamRoom
} from '@/components/delivery/lib/team-chat-store'
import { TodayView } from '@/components/delivery/views/TodayView'
import { TasksDeliveryHubView } from '@/components/delivery/views/TasksDeliveryHubView'
import { ProjectsGitView } from '@/components/delivery/views/ProjectsGitView'
import { DeploymentsView } from '@/components/delivery/views/DeploymentsView'
import { InterfaceCenterView } from '@/components/delivery/views/InterfaceCenterView'
import { OpsKnowledgeHubView } from '@/components/delivery/views/OpsKnowledgeHubView'
import { SettingsGovernanceHubView } from '@/components/delivery/views/SettingsGovernanceHubView'
import { WeComMessagesView } from '@/components/delivery/views/WeComMessagesView'
import { MobileTeamChatView } from './MobileTeamChatView'
import {
  fetchMobileAuthStatus,
  logoutMobileSession,
  subscribeMobileUnauthorized
} from './mobile-delivery-web-bridge'

type MobileTabId = DeliveryModuleId | 'wecom'

const ALL_MOBILE_TABS: {
  id: MobileTabId
  label: string
  shortLabel: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  {
    id: 'today',
    label: '指挥台',
    shortLabel: '指挥台',
    description: '待办、额度、Jira 与端口总览',
    icon: LayoutDashboard
  },
  {
    id: 'team-chat',
    label: '团队群聊',
    shortLabel: '群聊',
    description: '多模型协作室与实时进度',
    icon: Users
  },
  {
    id: 'deployments',
    label: '项目部署',
    shortLabel: '部署',
    description: '云效与 Jenkins 一键发版与日志',
    icon: Rocket
  },
  {
    id: 'tasks-hub',
    label: '任务与交付',
    shortLabel: '任务',
    description: 'Jira、需求开发、缺陷修复与队列',
    icon: CalendarRange
  },
  {
    id: 'wecom',
    label: '企微与汇报',
    shortLabel: '企微',
    description: '企业微信群消息预览、发送与历史',
    icon: MessageSquare
  },
  {
    id: 'projects',
    label: '项目与 Git',
    shortLabel: '项目',
    description: '本地仓库分支、变更与 MR 检查',
    icon: FolderGit2
  },
  {
    id: 'interfaces',
    label: '接口中心',
    shortLabel: '接口',
    description: '接口文档清单与在线 HTTP 联调',
    icon: Network
  },
  {
    id: 'ops-knowledge',
    label: '运维与知识',
    shortLabel: '运维',
    description: '端口监控、系统导航与 Confluence',
    icon: Radio
  },
  {
    id: 'delivery-settings',
    label: '设置与集成',
    shortLabel: '设置',
    description: '后端状态、CLI 账号与插件治理',
    icon: Settings2
  }
]

const PRIMARY_TAB_IDS: MobileTabId[] = ['today', 'team-chat', 'deployments', 'tasks-hub']
const MORE_TAB_IDS: MobileTabId[] = [
  'wecom',
  'projects',
  'interfaces',
  'ops-knowledge',
  'delivery-settings'
]

function readInitialTab(): MobileTabId {
  const hash = window.location.hash.replace(/^#/, '').trim() as MobileTabId
  return ALL_MOBILE_TABS.some((item) => item.id === hash) ? hash : 'today'
}

function readInitialDark(): boolean {
  return document.documentElement.classList.contains('dark')
}

export function MobileDeliveryApp(): React.JSX.Element {
  const [authLoading, setAuthLoading] = useState(true)
  const [device, setDevice] = useState<DeliveryMobileWebDevice | null>(null)
  const [activeTab, setActiveTab] = useState<MobileTabId>(readInitialTab)
  const [moreOpen, setMoreOpen] = useState(false)
  const [status, setStatus] = useState<DeliveryConnectionStatus | null>(null)
  const [liveTick, setLiveTick] = useState(0)
  const [darkMode, setDarkMode] = useState(readInitialDark)

  const checkAuth = useCallback(async () => {
    setAuthLoading(true)
    const auth = await fetchMobileAuthStatus()
    setDevice(auth.authenticated ? auth.device : null)
    setAuthLoading(false)
  }, [])

  useEffect(() => {
    void checkAuth()
    return subscribeMobileUnauthorized(() => {
      setDevice(null)
      setAuthLoading(false)
    })
  }, [checkAuth])

  const selectTab = useCallback((tab: MobileTabId) => {
    setActiveTab(tab)
    setMoreOpen(false)
    window.history.replaceState(null, '', `#${tab}`)
  }, [])

  useEffect(() => {
    registerMobileDeliveryNavigator({
      navigateModule: (moduleId) => selectTab(moduleId),
      openTeamChat: (options) => {
        selectTab('team-chat')
        if (options?.createNew) {
          startNewTeamRoom(options.workspacePath)
        } else if (options?.roomId) {
          selectTeamRoom(options.roomId)
        }
        void refreshTeamDashboard(true)
      }
    })
    return () => registerMobileDeliveryNavigator(null)
  }, [selectTab])

  const refreshStatus = useCallback(async () => {
    if (!device) {
      return
    }
    try {
      const next = await getDeliveryStatus(true)
      setStatus(next)
    } catch {
      // Unauthorized handled by bridge.
    }
  }, [device])

  useEffect(() => {
    if (!device) {
      return
    }
    void refreshStatus()
    let timer: ReturnType<typeof setTimeout> | null = null
    const bump = (): void => {
      if (timer) {
        return
      }
      timer = setTimeout(() => {
        timer = null
        setLiveTick((tick) => tick + 1)
      }, 650)
    }
    const offWorkspace = subscribeDeliveryStream('workspace', bump)
    const offRuntimes = subscribeDeliveryStream('agent-runtimes', bump)
    const offWorkflow = subscribeDeliveryStream('workflow', bump)
    return () => {
      offWorkspace()
      offRuntimes()
      offWorkflow()
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [device, refreshStatus])

  const toggleTheme = (): void => {
    const next = !darkMode
    setDarkMode(next)
    document.documentElement.classList.toggle('dark', next)
  }

  if (authLoading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted-foreground">
        <div className="flex flex-col items-center gap-2.5 text-xs">
          <Loader2 className="size-6 animate-spin text-primary" />
          <span>正在连接电脑端 Delivery Workspace...</span>
        </div>
      </div>
    )
  }

  if (!device) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background p-6 text-foreground">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center shadow-lg">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <QrCode className="size-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold">需要在电脑端扫码配对</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              当前浏览器尚未授权或配对已被电脑端移除。请在电脑端打开 Delivery Workspace → 「设置 →
              移动端」或「交付设置」，使用手机相机扫描配对二维码即可免密接入。
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="w-full gap-1.5"
            onClick={() => void checkAuth()}
          >
            <RefreshCw className="size-3.5" />
            重新检查授权状态
          </Button>
        </div>
      </div>
    )
  }

  const currentTabMeta = ALL_MOBILE_TABS.find((item) => item.id === activeTab) ?? ALL_MOBILE_TABS[0]
  const isMoreActive = MORE_TAB_IDS.includes(activeTab)

  return (
    <div
      data-delivery-mobile-app=""
      className="flex h-dvh flex-col overflow-hidden bg-background text-foreground"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/85 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'size-2 shrink-0 rounded-full',
              status?.connected ? 'bg-emerald-500' : 'bg-amber-500'
            )}
            title={status?.connected ? 'Delivery 后端已连接' : '连接检测中'}
          />
          <span className="truncate text-sm font-semibold">{currentTabMeta.label}</span>
          {status?.port ? (
            <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground sm:inline">
              :{status.port}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="size-8 p-0 text-muted-foreground"
            onClick={() => {
              setLiveTick((tick) => tick + 1)
              void refreshStatus()
            }}
            aria-label="刷新"
          >
            <RefreshCw className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="size-8 p-0 text-muted-foreground"
            onClick={toggleTheme}
            aria-label="切换主题"
          >
            {darkMode ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'today' ? (
          <TodayView liveTick={liveTick} onNavigate={selectTab} />
        ) : activeTab === 'team-chat' ? (
          <MobileTeamChatView liveTick={liveTick} />
        ) : activeTab === 'deployments' ? (
          <DeploymentsView liveTick={liveTick} />
        ) : activeTab === 'tasks-hub' ? (
          <TasksDeliveryHubView liveTick={liveTick} />
        ) : activeTab === 'wecom' ? (
          <WeComMessagesView />
        ) : activeTab === 'projects' ? (
          <ProjectsGitView liveTick={liveTick} />
        ) : activeTab === 'interfaces' ? (
          <InterfaceCenterView liveTick={liveTick} />
        ) : activeTab === 'ops-knowledge' ? (
          <OpsKnowledgeHubView liveTick={liveTick} />
        ) : (
          <SettingsGovernanceHubView
            status={status}
            onStatusChange={setStatus}
            liveTick={liveTick}
          />
        )}
      </main>

      <nav className="grid shrink-0 grid-cols-5 border-t border-border bg-card/95 px-1 pt-1 pb-[calc(0.375rem+env(safe-area-inset-bottom))] backdrop-blur">
        {PRIMARY_TAB_IDS.map((tabId) => {
          const meta = ALL_MOBILE_TABS.find((item) => item.id === tabId)!
          const Icon = meta.icon
          const active = activeTab === tabId
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => selectTab(tabId)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium transition-colors',
                active ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              <Icon className="size-4" />
              <span>{meta.shortLabel}</span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            'flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium transition-colors',
            isMoreActive || moreOpen ? 'text-primary' : 'text-muted-foreground'
          )}
        >
          <Grid2x2 className="size-4" />
          <span>更多</span>
        </button>
      </nav>

      {moreOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/55 backdrop-blur-[1px]"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="flex max-h-[82dvh] w-full flex-col rounded-t-2xl border-t border-border bg-background pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
              <div>
                <div className="text-sm font-semibold">全部交付模块</div>
                <div className="text-2xs text-muted-foreground">当前设备：{device.label}</div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="size-8 p-0"
                onClick={() => setMoreOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-1 gap-2">
                {MORE_TAB_IDS.map((tabId) => {
                  const meta = ALL_MOBILE_TABS.find((item) => item.id === tabId)!
                  const Icon = meta.icon
                  const active = activeTab === tabId
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => selectTab(tabId)}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
                        active
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border bg-card/60 text-foreground'
                      )}
                    >
                      <Icon className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">{meta.label}</div>
                        <div className="truncate text-2xs text-muted-foreground">
                          {meta.description}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
              <div className="mt-4 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 text-destructive hover:text-destructive"
                  onClick={() => {
                    setMoreOpen(false)
                    void logoutMobileSession()
                  }}
                >
                  <LogOut className="size-3.5" />
                  退出登录并取消本机授权
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
