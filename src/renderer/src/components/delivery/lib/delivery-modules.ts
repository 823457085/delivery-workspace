import { translate } from '@/i18n/i18n'
import type { LucideIcon } from 'lucide-react'
import {
  Bot,
  CalendarRange,
  FolderGit2,
  LayoutDashboard,
  Network,
  Radio,
  Rocket,
  Settings2,
  Users
} from 'lucide-react'
import type {
  DeliveryModuleGroupId,
  DeliveryModuleId
} from '../../../../../shared/delivery/delivery-ipc-types'

export type DeliveryModuleMeta = {
  id: DeliveryModuleId
  group: DeliveryModuleGroupId
  label: string
  shortLabel: string
  description: string
  icon: LucideIcon
  keywords: string[]
}

export const DELIVERY_MODULE_GROUPS: { id: DeliveryModuleGroupId; label: string }[] = [
  { id: 'core', label: 'AI 指挥与交付' },
  { id: 'engineering', label: '工程与运维' },
  { id: 'governance', label: '治理' }
]

export const DELIVERY_MODULES: DeliveryModuleMeta[] = [
  {
    id: 'today',
    group: 'core',
    label: '指挥台',
    shortLabel: '指挥台',
    description: '今日待办、Jira 关注项、多模型真实剩余额度、团队协作室与本机活跃端口全景',
    icon: LayoutDashboard,
    keywords: ['today', 'overview', 'command', 'quota', 'todo', '指挥台', '今日', '总览', '额度']
  },
  {
    id: 'team-chat',
    group: 'core',
    label: '团队群聊与额度',
    shortLabel: '团队群聊',
    description: '多模型团队协作室、真实剩余额度监控、失败备用模型自动接续与交接',
    icon: Users,
    keywords: ['team', 'group', 'chat', 'quota', 'usage', '团队', '群聊', '额度']
  },
  {
    id: 'tasks-hub',
    group: 'core',
    label: '任务与交付',
    shortLabel: '任务与交付',
    description: 'Jira 任务与排期日历、需求开发、Jira 缺陷修复与自动化交付队列',
    icon: CalendarRange,
    keywords: [
      'jira',
      'tasks',
      'calendar',
      'design',
      'fix',
      'queue',
      '任务',
      '需求',
      '缺陷',
      '队列'
    ]
  },
  {
    id: 'projects',
    group: 'engineering',
    label: '项目与 Git / MR',
    shortLabel: '项目与 Git',
    description: '本地仓库扫描、分支与变更审查，一键挂载到隔离 Worktree 开工',
    icon: FolderGit2,
    keywords: ['projects', 'git', 'mr', 'pr', 'branch', 'repo', '本地项目', '代码']
  },
  {
    id: 'deployments',
    group: 'engineering',
    label: '项目部署',
    shortLabel: '项目部署',
    description: 'Jenkins 与云效流水线绑定、一键发版触发、构建进度与实时日志',
    icon: Rocket,
    keywords: ['deploy', 'jenkins', 'yunxiao', 'ci', 'cd', '部署', '发版']
  },
  {
    id: 'interfaces',
    group: 'engineering',
    label: '接口中心',
    shortLabel: '接口中心',
    description: '接口文档清单、Apifox 同步与在线 HTTP 调试联调',
    icon: Network,
    keywords: ['interface', 'api', 'apifox', 'debug', '接口', '联调']
  },
  {
    id: 'ops-knowledge',
    group: 'engineering',
    label: '运维与知识',
    shortLabel: '运维与知识',
    description: '本机监听端口监控启停、系统环境与账号导航、Confluence 文档全文检索',
    icon: Radio,
    keywords: ['ports', 'systems', 'confluence', 'wiki', '端口', '系统导航', '知识', '文档']
  },
  {
    id: 'delivery-settings',
    group: 'governance',
    label: '设置与集成',
    shortLabel: '设置与集成',
    description: 'Delivery 后端托管、Chrome 复用、CLI/Cursor 账号、企微群汇报与插件开关',
    icon: Settings2,
    keywords: ['settings', 'chrome', 'accounts', 'wecom', 'plugins', '设置', '企微', '插件', '汇报']
  },
  {
    id: 'personal-agent',
    group: 'core',
    get label() {
      return translate('personalAgent.name', 'Personal agent')
    },
    get shortLabel() {
      return this.label
    },
    get description() {
      return translate(
        'personalAgent.description',
        'Priorities, delivery risks, decisions and tomorrow’s work'
      )
    },
    icon: Bot,
    get keywords() {
      return ['lzr-day', translate('personalAgent.takeOver', 'Take over today')]
    }
  }
]

export function getDeliveryModuleMeta(id: DeliveryModuleId): DeliveryModuleMeta {
  return DELIVERY_MODULES.find((item) => item.id === id) ?? DELIVERY_MODULES[0]
}
