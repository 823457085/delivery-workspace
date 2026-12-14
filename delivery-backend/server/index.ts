import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import fs from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import {
  applySecurityResponseHeaders,
  isAllowedLocalHostHeader,
  isExactJsonContentType,
  readUtf8JsonBody
} from './http-security.js'
import { createService } from './service.js'
import { proxySource } from './source-proxy.js'
import { createSourceBackend } from './source-backend.js'
import { createDesignExecutor } from './design-executor/service.js'
import { createCliQueue } from './cli-queue.js'
import { createAgentTeamService } from './agent-team-service.js'
import { createAgentGroupChat } from './agent-group-chat.js'
import { createAgentGroupChatRoutes } from './agent-group-chat-routes.js'
import { createAgentRemoteDelivery } from './agent-remote-delivery.js'
import { createAgentRemoteDeliveryConfluence } from './agent-remote-delivery-confluence.js'
import { createAgentUsageStore } from './agent-usage.js'
import { createAgentTeamGovernance } from './agent-team-governance.js'
import { createAgentTeamRoutes } from './agent-team-routes.js'
import { createAgentRuntimeService, resolveWorkspace } from './agent-runtime.js'
import { createBrowserConnectionHost } from './browser-connection-host.js'
import { createBrowserConnectionRoute } from './browser-connection-route.js'
import { createCursorAccountsService } from './cursor-accounts.js'
import { createCursorAccountsRoute } from './cursor-accounts-route.js'
import {
  createDesktopAccountsService,
  createDesktopAccountsRoute,
  DesktopAccountError
} from './desktop-accounts.js'
import { accountProviders, type AccountProvider } from '../shared/cursor-accounts.js'
import { createTaskFlowWorkbenchRoute } from './taskflow-workbench.js'
import { createTaskFlowBridgeRoute, ensureTaskFlowBridgeToken } from './taskflow-bridge.js'
import {
  agentAccessSchema,
  agentAttachmentIdsSchema,
  agentReasoningSchema,
  agentServiceTierSchema,
  agentStartSchema,
  agentCustomModelSchema
} from './agent-runtime-input.js'
import { browserAgentRun, createAgentRuntimeStream } from './agent-runtime-stream.js'
import { createAgentAttachmentStore } from './agent-attachments.js'
import {
  isAgentImageAttachment,
  maxAgentAttachmentBytes,
  maxAgentConversationWorkspaces,
  type AgentRun
} from '../shared/agent-runtime.js'
import { listCodexSkills } from './codex-skills.js'
import {
  parseMentionGroundingQuery,
  searchWorkspaceMentionGrounding
} from './workspace-mention-grounding.js'
import { createWorkspacePickerRoute } from './workspace-picker.js'
import {
  createWorkspaceAppRoute,
  createWorkspaceTerminalRoute,
  openWorkspaceTerminal,
  openWorkspaceCursor
} from './workspace-terminal.js'
import { createIntegrationStore } from './api-integration.js'
import { createApexBffReviewStore } from './apex-bff-review.js'
import { createWecomIntegration } from './wecom-integration.js'
import { createWorkspaceTodos } from './workspace-todos.js'
import {
  createOverseasRequirements,
  createOverseasRequirementRoutes
} from './overseas-requirements.js'
import { createWorkspaceTodoRoutes } from './workspace-todo-routes.js'
import { createTaskflowTodos } from './taskflow-todos.js'
import { createProjectWorkspaces } from './project-workspaces.js'
import { createProjectWorkspaceRoutes } from './project-workspace-routes.js'
import { createProjectLaunch, createProjectLaunchRoutes } from './project-launch.js'
import { createWorkspaceBrowserRoute } from './workspace-browser.js'
import { createWorkspaceUsageCheck, readWorkspaceCwds } from './project-workspace-usage.js'
import { createWorkspaceReports } from './workspace-reports.js'
import { createWorkspaceReportRoutes } from './workspace-report-routes.js'
import { readWorkspaceReportSnapshot } from './workspace-report-source.js'
import { createClaudeUsageReader } from './claude-usage.js'
import {
  createCodexPlanUsageReader,
  createCodexUsageReader,
  requestCodexUsage,
  requestSavedCodexUsage
} from './codex-usage.js'
import { createCursorUsageReader } from './cursor-usage.js'
import { createAntigravityUsageReader } from './antigravity-usage.js'
import { createAgentNoteStore } from './agent-notes.js'
import { createIntegrationRuntime } from './plugins/integration-runtime.js'
import { assertIntegrationRequest } from './plugins/definitions.mjs'
import { createPluginStore } from './plugins/store.mjs'
import { createCustomPluginRuntime } from './plugins/custom-runtime.js'
import { createPluginApplications } from './plugins/applications.js'
import { discoverBundledPlugins } from './plugins/bundled-packages.js'
import { createPluginDistribution } from './plugins/distribution.js'
import { servePluginCenter } from './plugins/management-assets.js'
import { createCustomPluginRoutes } from './plugins/custom-routes.js'
import { createPluginJira } from './plugins/host-jira.js'
import { createSystemCatalog, createSystemCatalogRoutes } from './system-catalog.js'
import { createInterfaceCenter, createInterfaceCenterRoutes } from './interface-center.js'
import { createRefactorControl } from './refactor-control.js'
import { createRequirementDevelopmentService } from './requirement-development.js'
import { createJiraFixService } from './jira-fix.js'
import { createJiraFixHandoffService } from './jira-fix-handoff.js'
import { createJiraDevTaskService } from './jira-dev-tasks.js'
import { createJiraDevAutomation } from './jira-dev-automation.js'
import { advanceJiraDevStatus } from './jira-dev-automation-status.js'
import { deliverJiraDevMergeRequest } from './jira-dev-automation-mr.js'
import { createConnectionSettings } from './jira-dev/index.mjs'
import { createJiraDevSync } from './jira-dev-sync.js'
import { createJiraHandoffClient } from './jira-handoff-client.js'
import { jiraReferenceSchema } from '../shared/jira-fix.js'
import {
  acquireStateServiceLease,
  createStateBackupStore,
  startPeriodicStateBackup
} from './state-backup.js'
import { createDeliveryAcceptanceStore } from './delivery-acceptance.js'
import { createDeliveryAcceptanceSourceResolver } from './delivery-acceptance-source.js'
import type { JiraDevScanPreview, MergeData } from '../shared/hub.js'
import { createWorkspaceVersionReader, workspaceStaticCacheControl } from './workspace-version.js'
import { serveWorkspaceStaticAsset } from './static-assets.js'
import { ensureWorkspaceBuild } from './workspace-build.js'
import {
  createWorkspaceRestart,
  createWorkspaceRestartRoute,
  isPm2ManagedWorkspace,
  restartTaskActive as activeStatus
} from './workspace-restart.js'
import { createStorageGovernance, createStorageGovernanceRoutes } from './storage-governance.js'
import { createJenkinsDeployments } from './jenkins-deployments.js'
import { createJenkinsDeploymentsRoute } from './jenkins-deployments-route.js'
import { createYunxiaoDeployments } from './yunxiao-deployments.js'
import { createAgentTranslateService } from './agent-translate.js'
import {
  executePortAction,
  parsePortList,
  scanListeningPorts,
  type PortActionRequest
} from './port-monitor.js'
import { createRefactorWorkspace } from './refactor-workspace.js'
import {
  readProjectGitSnapshot,
  readProjectTree,
  readProjectCode,
  saveProjectCode,
  readProjectDiff,
  readProjectStashDiff,
  readProjectCommitDetail,
  executeProjectGitAction,
  readShareConfig,
  updateShareConfig
} from './project-git.js'
import {
  listProjectMergeRequests,
  readProjectMergeRequestWatch,
  prepareProjectMergeRequest,
  reconcileProjectMergeRequest,
  createProjectMergeRequest,
  mergeProjectMergeRequest,
  updateProjectMergeRequestTitle,
  updateProjectMergeRequestDescription
} from './project-merge-request.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDirectory = path.resolve(process.env.DELIVERY_DIST_DIR || path.join(root, 'dist'))
const hostedBySystemd = process.env.DELIVERY_WORKSPACE_SUPERVISOR === 'systemd'
const readVersion = await createWorkspaceVersionReader(root, distDirectory)
let startupBuildError: string | undefined
const readWorkspaceVersion = async () => {
  const version = await readVersion()
  // 页面已由后续构建更新时，清除启动阶段遗留的构建失败提示。
  if (version.frontend && version.frontend.buildSourceHash === version.diskBuildSourceHash)
    startupBuildError = undefined
  return { ...version, ...(startupBuildError ? { buildError: startupBuildError } : {}) }
}
const port = Number(process.env.PORT ?? 5199)
const dataDirectory = process.env.DELIVERY_DATA_DIR ?? path.join(root, '.data')
const workspaceBuildOptions = { logFile: path.join(dataDirectory, 'workspace-build.log') }
const releaseStateLease = await acquireStateServiceLease(dataDirectory)
if (hostedBySystemd) {
  const version = await readVersion()
  if (
    !version.diskBuildSourceHash ||
    version.frontend?.buildSourceHash !== version.diskBuildSourceHash
  ) {
    startupBuildError = '服务器发布包缺少与当前源码匹配的页面产物，请重新发布工作台。'
    console.error(startupBuildError)
  }
} else if (!process.argv.includes('--dev')) {
  try {
    const result = await ensureWorkspaceBuild(root, distDirectory, workspaceBuildOptions)
    console.log(result.rebuilt ? '页面自动构建完成' : '页面构建已是最新')
  } catch (error) {
    startupBuildError = error instanceof Error ? error.message : '页面自动构建失败，请重试重启。'
    console.error(startupBuildError)
  }
}
const activeSseResponses = new Set<http.ServerResponse>()
function trackSse(response: http.ServerResponse) {
  activeSseResponses.add(response)
  response.once('close', () => activeSseResponses.delete(response))
}
function closeActiveSseStreams() {
  for (const response of activeSseResponses) {
    try {
      if (!response.destroyed) response.end()
    } catch {
      /* 忽略已关闭连接 */
    }
  }
  activeSseResponses.clear()
}
const stateBackup = await createStateBackupStore(dataDirectory)
let initialBackupTask: Promise<void> | undefined
function scheduleInitialStateBackup() {
  if (initialBackupTask) return
  initialBackupTask = (async () => {
    if (await stateBackup.hasRecentCleanSnapshot(45_000)) return
    const initialBackup = await stateBackup.snapshot()
    for (const entry of initialBackup.entries.filter((entry) => entry.status === 'failed')) {
      console.error(`关键状态备份失败：${entry.path}：${entry.error}`)
    }
  })().catch((error) =>
    console.error('启动状态备份检查失败：', error instanceof Error ? error.message : String(error))
  )
}
const stopPeriodicBackup = startPeriodicStateBackup(stateBackup)
const stopStateBackup = async () => {
  await stopPeriodicBackup()
  await initialBackupTask
}
const sourceBackend = await createSourceBackend(port)
const [
  service,
  designExecutor,
  cliQueue,
  agentAttachments,
  agentNotes,
  systemCatalog,
  interfaceCenter,
  agentUsage,
  workspaceTodos
] = await Promise.all([
  createService(dataDirectory, {
    model: process.env.DELIVERY_MODEL || undefined,
    readSource: () => sourceBackend.readMergePlan(false)
  }),
  createDesignExecutor(path.join(dataDirectory, 'design-executor')),
  createCliQueue(dataDirectory),
  createAgentAttachmentStore(path.join(dataDirectory, 'agent-runtimes', 'attachments')),
  createAgentNoteStore(path.join(dataDirectory, 'agent-notes')),
  createSystemCatalog(
    path.join(dataDirectory, 'system-catalog'),
    sourceBackend.confluenceReadRequest,
    undefined,
    sourceBackend.readLocalProjects
  ),
  createInterfaceCenter(path.join(dataDirectory, 'interface-center')),
  createAgentUsageStore(path.join(dataDirectory, 'agent-runtimes'), {
    writeJson: stateBackup.writeJson
  }),
  createWorkspaceTodos(path.join(dataDirectory, 'workspace-todos')).then((local) =>
    createTaskflowTodos(local, {
      markerFile: path.join(dataDirectory, 'workspace-todos', 'taskflow-imported.json'),
      disabled: process.env.DELIVERY_TASKFLOW_TODOS === '0',
      log: (message) => console.log(message)
    })
  )
])
const integrationRuntime = createIntegrationRuntime({
  root,
  directory: dataDirectory,
  source: sourceBackend,
  port,
  json,
  body
})
const systemCatalogRoutes = createSystemCatalogRoutes(systemCatalog, { json, body, port })
const interfaceCenterRoutes = createInterfaceCenterRoutes(interfaceCenter, { json, body, port })
const agentTranslate = createAgentTranslateService()
const browserConnection = createBrowserConnectionHost({ rootDirectory: root, dataDirectory })
const browserConnectionRoute = createBrowserConnectionRoute(browserConnection, { json, body, port })
// 团队流程派发前读取各执行器额度，账号切换时以 runtimeStatusVersion 隔离缓存，防止旧账号空额度阻塞新账号。
let currentRuntimeStatusVersion = () => 0
function versionedUsageReader<
  T extends { available: boolean; checkedAt: string; message?: string }
>(
  reader: (force?: boolean, contextKey?: string) => Promise<T>,
  staleFallback: (checkedAt: string) => T
) {
  return async (force = false): Promise<T> => {
    const version = currentRuntimeStatusVersion()
    const usage = await reader(force, String(version))
    return version === currentRuntimeStatusVersion()
      ? usage
      : staleFallback(new Date().toISOString())
  }
}
// An official quota request can refresh credentials after a 401. Let it finish
// before checking or changing the same Codex login, including a queued switch.
let codexCredentialAccess = Promise.resolve()
function withCodexCredentialAccess<T>(action: () => Promise<T>): Promise<T> {
  const result = codexCredentialAccess.then(action)
  codexCredentialAccess = result.then(
    () => {},
    () => {}
  )
  return result
}
const codexUsageReader = createCodexUsageReader(undefined, undefined, (binary) =>
  withCodexCredentialAccess(() => requestCodexUsage(binary))
)
const claudeUsageReader = createClaudeUsageReader()
const cursorUsageReader = createCursorUsageReader()
const readAntigravityUsage = createAntigravityUsageReader()
const readCodexUsage = versionedUsageReader(codexUsageReader, (checkedAt) => ({
  available: false,
  checkedAt,
  errorKind: 'unavailable' as const,
  message: '账号状态已变化，请刷新额度'
}))
const readClaudeUsage = versionedUsageReader(claudeUsageReader, (checkedAt) => ({
  available: false,
  checkedAt,
  message: '账号状态已变化，请刷新额度'
}))
const readCursorUsage = versionedUsageReader(cursorUsageReader, (checkedAt) => ({
  available: false,
  checkedAt,
  message: '账号状态已变化，请刷新额度'
}))
async function readAntigravityGateUsage(force = false) {
  const version = currentRuntimeStatusVersion()
  const usage = await readAntigravityUsage(force, String(version))
  if (version !== currentRuntimeStatusVersion() || !usage.available || usage.stale) {
    return {
      available: false,
      checkedAt: usage.checkedAt,
      message: usage.message || '额度暂不可用'
    }
  }
  const activeBuckets = usage.groups
    .flatMap((group) => group.buckets)
    .filter((bucket) => !bucket.disabled)
  if (!activeBuckets.length) return { available: false, checkedAt: usage.checkedAt }
  const maxRemaining = Math.max(...activeBuckets.map((bucket) => bucket.remainingPercent))
  return {
    available: true,
    checkedAt: usage.checkedAt,
    primary: {
      usedPercent: Math.max(0, Math.min(100, 100 - maxRemaining)),
      remainingPercent: maxRemaining,
      windowDurationMins: null,
      resetsAt: null
    }
  }
}
const providerUsageReaders = {
  codex: readCodexUsage,
  claude: readClaudeUsage,
  cursor: readCursorUsage,
  antigravity: readAntigravityGateUsage
}
const customPluginsDirectory = path.join(dataDirectory, 'custom-plugins')
void workspaceTodos
  .refresh()
  .catch((error) =>
    console.warn(`任务中心待办暂未加载：${error instanceof Error ? error.message : error}`)
  )
const customPlugins = await createCustomPluginRuntime(customPluginsDirectory, workspaceTodos)
const pluginJira = await createPluginJira(
  customPluginsDirectory,
  customPlugins,
  sourceBackend.jiraIssueRequest
)
const agentRuntimes = await createAgentRuntimeService(path.join(dataDirectory, 'agent-runtimes'), {
  browserRootDirectory: root,
  chromeTaskEndpoint: browserConnection.taskEndpoint,
  workspaceSnapshotExclusions: [
    dataDirectory,
    path.join(root, '.local', 'logs'),
    ...(process.env.DELIVERY_SOURCE_DATA_DIR ? [process.env.DELIVERY_SOURCE_DATA_DIR] : [])
  ],
  readProviderUsage: providerUsageReaders,
  onFinalized: (run) =>
    agentUsage
      .upsert({
        runId: run.id,
        workflowId: run.team?.taskId.replace(/^(?:draft|opinion):/, '') || run.task?.workflow?.id,
        profileId: run.team?.profileId || run.task?.profileId,
        provider: run.provider,
        model: run.model,
        createdAt: run.createdAt,
        completedAt: run.updatedAt,
        round: run.task?.workflow?.round,
        usage: run.usage!
      })
      .then(() => {}),
  stateBackup,
  resolveKnowledge: async (objective) =>
    (
      await Promise.all([
        agentNotes.resolveReferences(objective),
        integrationRuntime.resolveKnowledge(objective),
        customPlugins.resolveReferences(objective)
      ])
    )
      .filter(Boolean)
      .join('\n\n'),
  resolveAttachments: agentAttachments.resolve,
  removeAttachments: agentAttachments.remove
})
currentRuntimeStatusVersion = () => agentRuntimes.runtimeStatusVersion()
const taskFlowWorkbenchRoute = createTaskFlowWorkbenchRoute({
  taskFlowApi: process.env.DELIVERY_TASKFLOW_API_URL || 'http://127.0.0.1:5187',
  runtime: agentRuntimes,
  body,
  json
})
const taskFlowBridgeRoute = createTaskFlowBridgeRoute({
  token: (await ensureTaskFlowBridgeToken(path.join(dataDirectory, 'taskflow-bridge'))).token,
  runtime: agentRuntimes,
  body,
  json
})
const pluginApplications = createPluginApplications(customPlugins, (app, directory) =>
  app === 'terminal'
    ? openWorkspaceTerminal(directory)
    : openWorkspaceCursor(directory, path.join(dataDirectory, 'cursor-workspaces'))
)
const pluginCenterDirectory = path.resolve(
  process.env.DELIVERY_PLUGIN_CENTER_DIR || path.join(root, 'vendor/plugin-center')
)
const pluginDistribution = createPluginDistribution(
  customPlugins,
  path.join(customPluginsDirectory, 'install-tasks'),
  () => integrationPlugins.catalogSources(),
  (id) => pluginApplications.stop(id)
)
const customPluginRoutes = createCustomPluginRoutes(customPlugins, pluginJira, {
  json,
  body,
  port,
  applications: pluginApplications,
  examples: await discoverBundledPlugins(path.join(root, 'plugins')),
  distribution: pluginDistribution,
  citations: (reference) => agentRuntimes.knowledgeCitations(reference)
})
const desktopAccounts = createDesktopAccountsService()
const accountServices = Object.fromEntries(
  accountProviders.map((provider) => [
    provider,
    createCursorAccountsService(agentRuntimes, {
      provider,
      ...(provider === 'codex' ? { withCredentialAccess: withCodexCredentialAccess } : {}),
      openDesktop: async () => {
        const desktop = await desktopAccounts.dashboard(provider)
        if (!desktop.canOpen) return { status: 'skipped' as const, message: desktop.message }
        const opened = await desktopAccounts.open(provider)
        return { status: 'opened' as const, message: opened.message }
      }
    })
  ])
) as Record<AccountProvider, ReturnType<typeof createCursorAccountsService>>
const accountRoutes = Object.fromEntries(
  accountProviders.map((provider) => [
    provider,
    createCursorAccountsRoute(accountServices[provider], provider)
  ])
) as Record<AccountProvider, ReturnType<typeof createCursorAccountsRoute>>
const desktopAccountRoute = createDesktopAccountsRoute({
  dashboard: desktopAccounts.dashboard,
  open: async (provider) => {
    if (!accountProviders.includes(provider as AccountProvider))
      return desktopAccounts.open(provider)
    try {
      return await accountServices[provider as AccountProvider].withDesktopOpen(() =>
        desktopAccounts.open(provider)
      )
    } catch (error) {
      if (error instanceof DesktopAccountError) throw error
      const message =
        error instanceof Error &&
        [
          '工作台正在退出',
          '另一个账号管理操作正在运行，请完成后再打开桌面应用',
          '桌面应用未能打开，请稍后重试'
        ].includes(error.message)
          ? error.message
          : '桌面端登录入口暂不可用，请稍后重试。'
      throw new DesktopAccountError(message)
    }
  }
})
const workspacePicker = createWorkspacePickerRoute()
const workspaceTerminal = createWorkspaceTerminalRoute()
const workspaceCursor = createWorkspaceAppRoute('Cursor', (directory) =>
  openWorkspaceCursor(directory, path.join(dataDirectory, 'cursor-workspaces'))
)
let groupChat: Awaited<ReturnType<typeof createAgentGroupChat>> | undefined
const jiraRuntime = {
  ...agentRuntimes,
  findJiraFix: (id: string) => {
    const group = groupChat?.jiraExecution(id)
    return group ? group.run : agentRuntimes.findJiraFix(id)
  },
  findRequirementDevelopment: (id: string) => {
    const group = groupChat?.jiraExecution(id)
    return group ? group.run : agentRuntimes.findRequirementDevelopment(id)
  }
}
const requirementDevelopment = await createRequirementDevelopmentService(
  path.join(dataDirectory, 'requirement-development'),
  jiraRuntime,
  undefined,
  { writeJson: stateBackup.writeJson, groupExecution: (id) => groupChat?.jiraExecution(id) }
)
const jiraFix = await createJiraFixService(
  path.join(dataDirectory, 'jira-fix'),
  jiraRuntime,
  sourceBackend,
  undefined,
  { groupExecution: (id) => groupChat?.jiraExecution(id) }
)
const jiraDevSync = createJiraDevSync({ dataDirectory })
let agentTeams: Awaited<ReturnType<typeof createAgentTeamService>> | undefined
let jiraDevAutomation: Awaited<ReturnType<typeof createJiraDevAutomation>> | undefined
const jiraDev = await createJiraDevTaskService({
  dataDirectory: path.join(dataDirectory, 'jira-dev'),
  connectionDirectory: path.join(dataDirectory, 'jira-dev'),
  runtime: agentRuntimes,
  prepareAutomationDelivery: async (task, launch) => jiraDevAutomation?.prepare(task, launch),
  automationDeliveryStatus: (taskId) => jiraDevAutomation?.status(taskId),
  onLaunch: async (task, launch) => jiraDevAutomation?.activate(task, launch),
  adoptJiraFix: (record) => jiraFix.adopt(record),
  adoptRequirement: async (record) => {
    const result = await requirementDevelopment.adopt(record)
    if (record.groupRoomId) await requirementDevelopment.synchronizeGroup(record.id)
    return result
  },
  preflightGroup: (revision, workspacePath, accessMode, sourceProjectPaths) => {
    if (!groupChat) throw new Error('团队群聊服务尚未就绪')
    return groupChat.preflightJira(revision, workspacePath, accessMode, sourceProjectPaths)
  },
  requirementReader: (revision) => {
    if (!groupChat) throw new Error('团队群聊服务尚未就绪')
    return groupChat.requirementReader(revision)
  },
  startGroup: async (input) => {
    if (!groupChat) throw new Error('团队群聊服务尚未就绪')
    await groupChat.startJira(input)
    const result = groupChat.jiraExecution(input.source.taskId)!
    return {
      groupRoomId: result.groupRoomId,
      groupProgress: result.groupProgress,
      runId: result.run?.id || ''
    }
  },
  findGroup: (id) => {
    const result = groupChat?.jiraExecution(id)
    return result
      ? {
          groupRoomId: result.groupRoomId,
          groupProgress: result.groupProgress,
          runId: result.run?.id || ''
        }
      : undefined
  },
  startTeam: async (input) => {
    if (!agentTeams) throw new Error('自动协作服务尚未就绪')
    const result = await agentTeams.chat({ ...input, attachmentIds: [] })
    return {
      teamTaskId: result.task.id,
      conversationId: result.conversationId,
      runId: result.runId,
      runStatus: agentRuntimes.getRun(result.runId)?.status
    }
  },
  findTeam: (requestId) => {
    const task = agentTeams
      ?.list()
      .find(
        (item) => item.requestIds?.[`chat:${requestId}`] || item.requestIds?.[`create:${requestId}`]
      )
    if (!task) return undefined
    const runId =
      [...task.nodes].reverse().find((node) => node.profileId === 'leader' && node.runId)?.runId ||
      ''
    return {
      teamTaskId: task.id,
      conversationId: task.parentConversationId,
      runId,
      runStatus: agentRuntimes.getRun(runId)?.status
    }
  },
  readHubIssue: (key) => sourceBackend.readJiraFixIssue(key)
})
const resolveLegacyAcceptance = createDeliveryAcceptanceSourceResolver(async () => {
  const [automation, catchup, merge, design, runtime] = await Promise.all([
    sourceBackend.readAutomation(),
    sourceBackend.readCatchup(),
    sourceBackend.readMergePlan(false),
    designExecutor.dashboard(),
    agentRuntimes.dashboard()
  ])
  return {
    automation,
    catchup,
    merge: merge as MergeData,
    design,
    runs: runtime.runs,
    workflows: runtime.workflows,
    requirements: requirementDevelopment.list(),
    fixes: jiraFix.list()
  }
})
const deliveryAcceptance = await createDeliveryAcceptanceStore(
  path.join(dataDirectory, 'delivery-acceptance'),
  (id) =>
    id.startsWith('team:')
      ? agentTeams?.acceptanceSource(id.slice(5))
      : resolveLegacyAcceptance(id),
  { writeJson: stateBackup.writeJson }
)
const jiraFixHandoff = await createJiraFixHandoffService(
  path.join(dataDirectory, 'jira-fix-handoffs'),
  (id) => {
    const record = jiraFix.list().find((item) => item.id === id)
    const group = groupChat?.jiraExecution(id)
    return record
      ? {
          record,
          run: jiraRuntime.findJiraFix(id),
          history: group
            ? group.runs.map((run) => ({
                objective: run.objective,
                result: run.result,
                status: run.status
              }))
            : agentRuntimes.jiraFixResults(id)
        }
      : undefined
  },
  createJiraHandoffClient(sourceBackend.jiraFixHandoffRequest),
  undefined,
  agentRuntimes
)
const [integration, apexBffReview, wecomIntegration, overseasRequirements, reportBot] =
  await Promise.all([
    createIntegrationStore(dataDirectory),
    createApexBffReviewStore(dataDirectory),
    createWecomIntegration(dataDirectory),
    createOverseasRequirements(path.join(dataDirectory, 'overseas-requirements'), (id) =>
      requirementDevelopment.list().some((record) => record.id === id)
    ),
    createWecomIntegration(path.join(dataDirectory, 'workspace-reports'), {
      configFile: path.join(dataDirectory, 'workspace-reports', 'bot.json')
    })
  ])
const integrationPlugins = await createPluginStore({
  catalogProbe: (config) =>
    pluginDistribution.checkConnection({
      id: 'connection-check',
      name: '市场连接',
      location: config.baseUrl || '',
      transport: config.transport || 'http',
      githubKind: config.githubKind,
      githubPath: config.githubPath,
      githubPolicy: config.githubPolicy,
      githubRef: config.githubRef,
      githubToken: config.githubToken
    }),
  port,
  wecomConfig: () => wecomIntegration.config(),
  legacyProbe: (id) =>
    id === 'jira'
      ? sourceBackend.jiraIssueRequest('myself')
      : sourceBackend.confluenceReadRequest('user/current')
})
const workspaceReports = await createWorkspaceReports(
  path.join(dataDirectory, 'workspace-reports'),
  {
    bots: { integration: wecomIntegration, dedicated: reportBot },
    readSnapshot: () =>
      readWorkspaceReportSnapshot({
        jira: () => sourceBackend.readIssues(),
        automation: () => sourceBackend.readAutomation(),
        runtime: () => agentRuntimes.dashboard(),
        design: () => designExecutor.dashboard(),
        requirements: () => requirementDevelopment.list(),
        fixes: () => jiraFix.list(),
        catchup: () => sourceBackend.readCatchup(),
        merge: async () => (await sourceBackend.readMergePlan(false)) as MergeData,
        teams: () => agentTeams?.list() || [],
        groups: () => groupChat?.dashboard().rooms || [],
        todos: () => workspaceTodos.list()
      }),
    onError: () => console.error('综合汇报调度失败，请在汇报策略中查看状态并核对本机存储或任务来源')
  }
)
const workspaceTodoRoutes = createWorkspaceTodoRoutes(workspaceTodos, { json, body, port })
const overseasRequirementRoutes = createOverseasRequirementRoutes(overseasRequirements, {
  json,
  body,
  port
})
const projectWorkspaceActivePaths = () => [
  ...agentRuntimes.activeWorkspacePaths(),
  ...(agentTeams?.storageIndex().activeWorkspacePaths || [])
]
const projectWorkspaces = await createProjectWorkspaces(
  path.join(dataDirectory, 'project-workspaces'),
  {
    readProjects: (refresh) => sourceBackend.readLocalProjects(refresh),
    withWorkspace: (directory, owner, action) =>
      agentRuntimes.withTeamWorkspace(directory, owner, action),
    checkBusy: createWorkspaceUsageCheck(projectWorkspaceActivePaths),
    inventoryUsageCheck: () => {
      let cwds: Promise<string> | undefined
      return createWorkspaceUsageCheck(
        projectWorkspaceActivePaths,
        () => (cwds ??= readWorkspaceCwds())
      )
    },
    sessionWorkspaces: agentRuntimes.sessionWorkspaces,
    sessionWorkspaceRoot: path.join(dataDirectory, 'agent-runtimes', 'workspaces'),
    protectedPaths: [root, dataDirectory, distDirectory],
    workspaceRoots: [
      path.join(root, 'workspaces'),
      ...['workspaces', 'team-workspaces', 'group-verifications'].map((name) =>
        path.join(dataDirectory, 'agent-runtimes', name)
      )
    ],
    canRun: () => !workspaceRestart.isRestarting()
  }
)
const projectWorkspaceRoutes = createProjectWorkspaceRoutes(projectWorkspaces, { json, body, port })
const projectLaunch = createProjectLaunch(path.join(dataDirectory, 'project-launch'), {
  root,
  dataDir: dataDirectory,
  selfPort: port
})
const projectLaunchRoutes = createProjectLaunchRoutes(projectLaunch, { json, body, port })
const workspaceBrowserRoute = createWorkspaceBrowserRoute()
const workspaceReportRoutes = createWorkspaceReportRoutes(workspaceReports, { json, body, port })

const readCodexPlanUsage = createCodexPlanUsageReader(undefined, (binary, account) =>
  withCodexCredentialAccess(() => requestSavedCodexUsage(binary, account))
)
agentTeams = await createAgentTeamService(
  path.join(dataDirectory, 'agent-runtimes'),
  agentRuntimes,
  {
    writeJson: stateBackup.writeJson,
    readAcceptance: deliveryAcceptance.get,
    readLegacyAcceptanceSource: resolveLegacyAcceptance,
    readProviderUsage: providerUsageReaders,
    readWorkspaceCandidates: async () => {
      const local = await sourceBackend.readLocalProjects().catch(() => undefined)
      return [root, ...(local?.projects || []).map((project) => project.path)]
    }
  }
)
const teamGovernance = await createAgentTeamGovernance(
  path.join(dataDirectory, 'agent-runtimes'),
  agentRuntimes,
  agentTeams,
  {
    usageStore: agentUsage,
    writeJson: stateBackup.writeJson,
    readProviderUsage: providerUsageReaders
  }
)
const teamRoutes = createAgentTeamRoutes(agentTeams, teamGovernance, agentUsage, {
  json,
  body,
  port,
  trackSse
})
groupChat = await createAgentGroupChat(path.join(dataDirectory, 'agent-runtimes'), agentRuntimes, {
  profiles: () => agentTeams!.profiles.read(),
  automatic: agentTeams,
  writeJson: stateBackup.writeJson,
  readProviderUsage: providerUsageReaders,
  onJiraCompleted: async (taskId) => {
    await jiraDev.synchronizeGroup(taskId)
    jiraDevAutomation?.refresh(taskId)
  }
})
const storageGovernance = createStorageGovernance(path.join(dataDirectory, 'agent-runtimes'), {
  dataDirectory,
  activeTaskIds: () => agentTeams?.storageIndex().activeTaskIds || new Set(),
  knownTaskIds: () => agentTeams?.storageIndex().knownTaskIds || new Set(),
  activeRunIds: () => {
    const ids = new Set(agentRuntimes.activeRunIds())
    for (const id of groupChat?.verificationIndex().activeRunIds || []) ids.add(id)
    return ids
  },
  activeWorkspacePaths: () => {
    const paths = new Set(agentRuntimes.activeWorkspacePaths())
    for (const ws of agentTeams?.storageIndex().activeWorkspacePaths || []) paths.add(ws)
    return paths
  },
  knownWorkspacePaths: () => {
    const paths = new Set(agentRuntimes.knownWorkspacePaths())
    for (const ws of agentTeams?.storageIndex().knownWorkspacePaths || []) paths.add(ws)
    return paths
  },
  knownGroupVerifications: () => groupChat?.verificationIndex().completed || new Map(),
  finishedTeamWorkspaces: () => [
    ...(agentTeams?.storageIndex().finishedTeamWorkspaces || []),
    ...agentRuntimes.finishedIsolatedWorkspaces()
  ],
  sourceCandidates: async () => {
    const local = await sourceBackend.readLocalProjects().catch(() => undefined)
    return [root, ...(local?.projects || []).map((project) => project.path)]
  }
})
const storageGovernanceRoutes = createStorageGovernanceRoutes(storageGovernance, {
  json,
  body,
  port
})
const jiraDevConnection = createConnectionSettings({
  dataDirectory: path.join(dataDirectory, 'jira-dev')
})
jiraDevAutomation = await createJiraDevAutomation({
  directory: path.join(dataDirectory, 'jira-dev', 'automation-delivery'),
  readSettings: async () => (await sourceBackend.readAutomation()).settings,
  readTask: jiraDev.deliveryTask,
  readIssue: async (binding) => {
    const issue = await sourceBackend.readJiraFixIssue(binding.key)
    if (!issue || issue.key !== binding.key || issue.url !== binding.url)
      throw new Error('巡检 Jira 来源与已绑定事项不一致。')
    return issue
  },
  readRun: async (taskId, workflow, launch) => {
    if (launch.groupRoomId) {
      const group = groupChat?.jiraExecution(taskId)
      if (group?.groupRoomId !== launch.groupRoomId) return
      const detail = groupChat!.detail(launch.groupRoomId)
      const round = detail.room.rounds.at(-1)
      if (group.groupProgress.state === 'running') {
        return round?.turns
          .map((turn) => detail.runs.find((run) => run.id === turn.runId))
          .find((run) => run?.status === 'running')
      }
      if (group.groupProgress.state !== 'completed') return
      const verifier = round?.turns
        .filter((turn) => turn.member.capability === 'verify' && turn.status === 'completed')
        .at(-1)
      return detail.runs.find((run) => run.id === verifier?.runId)
    }
    if (launch.teamTaskId) {
      const task = agentTeams?.getTask(launch.teamTaskId)
      if (!task) return
      if (!['awaiting_acceptance', 'accepted', 'completed'].includes(task.state)) {
        return ['running', 'planning'].includes(task.state)
          ? agentRuntimes.teamRuns(task.id).find((run) => run.status === 'running')
          : undefined
      }
      const current = await agentTeams?.acceptanceSource(task.id)
      if (!current || current.active) return
      const verifier = task.nodes
        .filter(
          (node) =>
            node.round === task.round && node.stage === 'verify' && node.status === 'completed'
        )
        .at(-1)
      return verifier?.runId ? agentRuntimes.getRun(verifier.runId) : undefined
    }
    const runs = agentRuntimes.jiraDevRuns(taskId, workflow)
    return runs.some((run) => run.id === launch.runId) ? runs.at(-1) : undefined
  },
  advance: async (binding, status, phase, beforeWrite) =>
    advanceJiraDevStatus(await jiraDevConnection.client(), binding, status, phase, beforeWrite),
  mergeRequest: (input, beforeCreate) =>
    deliverJiraDevMergeRequest(input, { dataDirectory, beforeCreate, pushVerifiedHead: true })
})
const unsubscribeJiraDevRuns = agentRuntimes.subscribe((_revision, run, finalized) => {
  const source = /^(?:jira-fix|requirement):([a-f0-9-]{36})$/.exec(run?.task?.sourceId || '')
  if (source && (finalized || run?.status === 'running')) jiraDevAutomation?.refresh(source[1]!)
  if (run?.team?.interactionMode === 'group' && run.status === 'running')
    jiraDevAutomation?.refreshGroup(run.team.taskId)
})
const unsubscribeJiraDevTeams = agentTeams.subscribe((event) =>
  jiraDevAutomation?.refreshTeam(event.taskId)
)
for (const task of await jiraDev.list()) {
  if (task.launch && jiraDevAutomation.status(task.taskId)) {
    await jiraDevAutomation.activate(await jiraDev.deliveryTask(task.taskId), task.launch)
  }
}
sourceBackend.connectJiraDevPreviews(jiraDev.prepareAutomationPreviews)
const confluenceDelivery = createAgentRemoteDeliveryConfluence(
  sourceBackend.confluenceReadRequest,
  (resource, method, body) => {
    if (!sourceBackend.confluencePublishRequest) throw new Error('Confluence 发布连接尚未就绪。')
    return sourceBackend.confluencePublishRequest(resource, method, body)
  }
)
const remoteDelivery = await createAgentRemoteDelivery({
  directory: path.join(dataDirectory, 'agent-remote-delivery'),
  find: (id) => groupChat!.detail(id),
  findGroup: (id) => {
    const result = groupChat?.jiraExecution(id)
    return result ? { groupRoomId: result.groupRoomId } : undefined
  },
  taskRuns: (taskId, workflow) => {
    const teamTask = agentTeams
      ?.list()
      .find(
        (item) =>
          item.requestIds?.[`chat:jira-dev:${taskId}`] ||
          item.requestIds?.[`create:jira-dev:${taskId}`]
      )
    return [
      ...agentRuntimes.jiraDevRuns(taskId, workflow, teamTask?.parentConversationId || ''),
      ...(teamTask ? agentRuntimes.teamRuns(teamTask.id) : [])
    ]
  },
  task: (id) => jiraDev.deliveryTask(id),
  lookupJiraTasks: (task) => jiraDev.deliveryJiraTasks(task),
  source: sourceBackend,
  lookupDesign: (input) => confluenceDelivery.lookup(input),
  publishComment: (taskId, body) => jiraDev.publishDeliveryComment(taskId, body),
  publishDesign: (input) => confluenceDelivery.publish(input),
  saveDesign: (taskId, input) => jiraDev.saveDeliveryDesign(taskId, input)
})
const groupChatRoutes = createAgentGroupChatRoutes(groupChat, { json, body, port }, remoteDelivery)
const deployments = await createJenkinsDeployments(dataDirectory, {
  readProjects: () => sourceBackend.readLocalProjects()
})
const yunxiaoDeployments = await createYunxiaoDeployments(dataDirectory)
const deploymentsRoute = createJenkinsDeploymentsRoute(deployments, yunxiaoDeployments)
const vite = process.argv.includes('--dev')
  ? await (
      await import('vite')
    ).createServer({ root, server: { middlewareMode: true }, appType: 'spa' })
  : null
const workflowContextSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(200),
    agentRunId: z.string().trim().min(1).max(200),
    workspacePath: z.string().trim().min(1).max(1000),
    branch: z.string().trim().max(300),
    provider: z.enum(['codex', 'cursor', 'claude', 'kiro', 'antigravity'])
  })
  .strict()
const startSchema = z
  .object({
    requirementId: z.string().regex(/^REQ-(?:CU-)?\d{3}$/),
    scenario: z.enum(['standard', 'missing-evidence', 'merge-conflict']),
    context: workflowContextSchema.optional()
  })
  .strict()
const resumeSchema = z.object({ action: z.enum(['approve', 'retest']) })
const agentResumeSchema = z
  .object({
    objective: z.string().max(200_000),
    attachmentIds: agentAttachmentIdsSchema,
    model: z.string().trim().max(100).optional(),
    reasoningEffort: agentReasoningSchema.optional(),
    serviceTier: agentServiceTierSchema.optional(),
    accessMode: agentAccessSchema.optional(),
    queuePlacement: z.enum(['append', 'next']).default('append')
  })
  .strict()
  .refine((input) => !!input.objective.trim() || !!input.attachmentIds.length, {
    message: '请填写消息或添加附件'
  })
const agentContinueSchema = agentResumeSchema.safeExtend({
  mode: z.enum(['agent', 'plan', 'ask']).optional()
})
const agentForkSchema = agentContinueSchema.safeExtend({ isolateWorkspace: z.boolean().optional() })
const agentSpawnSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    objective: z.string().trim().min(1).max(200_000),
    role: z.enum(['worker', 'reviewer']).default('worker'),
    dependsOnConversationIds: z.array(z.string().trim().min(1).max(200)).max(12).default([])
  })
  .strict()
const agentTaskWorkflowSchema = z
  .object({
    templateId: z.literal('implement-review'),
    objective: z.string().trim().min(1).max(200_000),
    model: z.string().trim().max(100).optional(),
    reasoningEffort: agentReasoningSchema.optional(),
    serviceTier: agentServiceTierSchema.optional(),
    accessMode: agentAccessSchema.optional(),
    attachmentIds: agentAttachmentIdsSchema
  })
  .strict()
// 团队模板的岗位、模型与权限由岗位配置决定，不接受输入框中的模型或访问模式。
const agentTeamWorkflowSchema = z
  .object({
    templateId: z.enum(['engineering', 'frontend']),
    objective: z.string().trim().min(1).max(200_000),
    attachmentIds: agentAttachmentIdsSchema,
    acceptanceCriteria: z.array(z.string().trim().max(2000)).max(30).default([]),
    allowedPaths: z.array(z.string().trim().max(300)).max(30).default([])
  })
  .strict()
const agentWorkflowDecisionSchema = z
  .object({
    action: z.enum(['extend', 'escalate', 'retry', 'takeover', 'cancel']),
    requestId: z.string().trim().min(8).max(100)
  })
  .strict()
const maxAgentAttachmentBase64Length = Math.ceil(maxAgentAttachmentBytes / 3) * 4
const agentAttachmentUploadSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    mimeType: z
      .string()
      .trim()
      .min(3)
      .max(100)
      .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
    data: z.string().min(1).max(maxAgentAttachmentBase64Length)
  })
  .strict()
const agentConversationTitleSchema = z.object({ title: z.string().trim().min(1).max(120) }).strict()
const agentConversationDeleteBatchSchema = z
  .object({
    targets: z
      .array(
        z
          .object({
            id: z.string().regex(/^[0-9a-f-]{36}$/),
            source: z.enum(['workspace', 'codex'])
          })
          .strict()
      )
      .min(1)
  })
  .strict()

let pendingMutations = 0
async function restartBlockers() {
  const [cli, design, automation, catchup, merge] = (await Promise.all([
    cliQueue.dashboard(),
    designExecutor.dashboard(),
    sourceBackend.readAutomation(),
    sourceBackend.readCatchup(),
    sourceBackend.readMergePlan(false)
  ])) as [
    Awaited<ReturnType<typeof cliQueue.dashboard>>,
    Awaited<ReturnType<typeof designExecutor.dashboard>>,
    Awaited<ReturnType<typeof sourceBackend.readAutomation>>,
    Awaited<ReturnType<typeof sourceBackend.readCatchup>>,
    MergeData
  ]
  if (
    !Array.isArray(automation.jobs) ||
    !Array.isArray(catchup.requirements) ||
    !Array.isArray(merge.items)
  ) {
    throw new Error('暂时无法核验后台任务状态，未执行重启。')
  }
  const blockers: string[] = []
  if (pendingMutations) blockers.push('正在处理的请求')
  if (!workspaceReports.isIdle()) blockers.push('任务汇报生成或推送')
  if (!projectWorkspaces.isIdle()) blockers.push('工作区清理')
  if (projectLaunch.isBusy()) blockers.push('项目启动或配置操作')
  if (!agentRuntimes.isIdle()) blockers.push('Agent 任务或工作区占用')
  if (agentTeams && !agentTeams.isIdle()) blockers.push('团队步骤衔接')
  if (groupChat && !groupChat.isIdle()) blockers.push('团队群聊派发')
  if (cli.enabled || ['running', 'draining'].includes(cli.status) || cli.runs.length)
    blockers.push('CLI 执行队列')
  if (design.runs.some((run) => activeStatus(run.status))) blockers.push('设计任务')
  if (
    !sourceBackend.isIdle() ||
    automation.running ||
    automation.weeklyReport.running ||
    automation.jobs.some((job) => activeStatus(job.status))
  )
    blockers.push('自动化任务')
  if (catchup.requirements.some((item) => activeStatus(item.session?.status)))
    blockers.push('追平任务')
  if (
    activeStatus(merge.pipeline?.status, false) ||
    merge.items.some((item) => activeStatus(item.pipeline?.status, false))
  )
    blockers.push('合入任务')
  if (!service.isIdle()) blockers.push('交付流程')
  if (refactorControl && !refactorControl.isIdle(false)) blockers.push('复测准备')
  if (!remoteDelivery.isIdle()) blockers.push('远端交付操作')
  if (!jiraDevAutomation?.isIdle()) blockers.push('研发任务自动交付')
  if (
    !requirementDevelopment.isIdle() ||
    !jiraFix.isIdle() ||
    !jiraFixHandoff.isIdle() ||
    !jiraDev.isIdle()
  )
    blockers.push('需求、修复或交接处理')
  if (Object.values(accountServices).some((accounts) => !accounts.isIdle()))
    blockers.push('账号操作')
  if (!deployments.isIdle()) blockers.push('Jenkins 部署或日志读取')
  if (!yunxiaoDeployments.isIdle()) blockers.push('云效部署提交或本机写入')
  return blockers
}
const workspaceRestart = createWorkspaceRestart({
  supervisor: hostedBySystemd ? 'systemd' : undefined,
  available: async () => hostedBySystemd || (await isPm2ManagedWorkspace(root)),
  prepare: hostedBySystemd ? undefined : () => agentRuntimes.prepareWorkspaceRestart(),
  update:
    hostedBySystemd || process.argv.includes('--dev')
      ? undefined
      : async () => {
          const [{ backend }, plugins] = await Promise.all([
            readVersion(),
            integrationPlugins.list()
          ])
          const pluginNeedsRestart = plugins.some((plugin) => plugin.restartRequired)
          const next = await ensureWorkspaceBuild(root, distDirectory, {
            ...workspaceBuildOptions,
            prepareOnly: true
          })
          if (next.build.backendSourceHash !== backend.sourceHash || pluginNeedsRestart) {
            if (next.rebuilt && next.build.backendSourceHash === backend.sourceHash) {
              await ensureWorkspaceBuild(root, distDirectory, {
                ...workspaceBuildOptions,
                backendSourceHash: backend.sourceHash
              })
            }
            return 'restart'
          }
          if (!next.rebuilt) return 'current'
          await ensureWorkspaceBuild(root, distDirectory, {
            ...workspaceBuildOptions,
            backendSourceHash: backend.sourceHash
          })
          return 'refresh'
        },
  blockers: restartBlockers,
  hold: () => sourceBackend.holdForRestart(),
  idleChecks: 1,
  restart: async () => {
    const backup = await stateBackup.snapshot()
    if (backup.entries.some((entry) => entry.status === 'failed'))
      throw new Error('关键状态备份失败，未执行重启，请检查本机存储。')
    if ((await restartBlockers()).length) throw new Error('任务状态发生变化，未执行重启，请重试。')
    closeActiveSseStreams()
    await shutdown(hostedBySystemd ? 75 : 0)
  }
})
const workspaceRestartRoute = createWorkspaceRestartRoute(workspaceRestart)
let refactorControl: Awaited<ReturnType<typeof createRefactorControl>>
const refactorWorkspace = await createRefactorWorkspace(
  root,
  path.join(dataDirectory, 'refactor-workspace'),
  { control: () => refactorControl }
)
refactorControl = await createRefactorControl(
  root,
  path.join(dataDirectory, 'refactor-control'),
  agentRuntimes,
  {
    teams: agentTeams,
    groups: groupChat,
    extraModules: () => refactorWorkspace.modules(),
    moduleConfig: (module) => refactorWorkspace.projectConfig(module),
    allowDispatch: async () =>
      !['waiting', 'restarting'].includes((await workspaceRestart.dashboard()).status)
  }
)

async function body(request: http.IncomingMessage, limit = 300_000): Promise<unknown> {
  return readUtf8JsonBody(request, limit)
}
function json(response: http.ServerResponse, code: number, value: unknown) {
  response.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  response.end(JSON.stringify(value))
}

const gzipJson = promisify(gzip)
async function sendAgentSnapshot<T extends { runs: AgentRun[] }>(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  snapshot: T
) {
  const visible = { ...snapshot, runs: snapshot.runs.map(browserAgentRun) }
  response.setHeader('Vary', 'Accept-Encoding')
  const encodings = (request.headers['accept-encoding'] || '').split(',')
  const acceptsGzip = encodings.some((encoding) => {
    const [name, quality] = encoding.trim().toLowerCase().split(';')
    return name.trim() === 'gzip' && (!quality || Number(quality.split('=')[1]) > 0)
  })
  if (acceptsGzip) {
    const compressed = await gzipJson(JSON.stringify(visible), { level: 1 })
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Encoding': 'gzip'
    })
    response.end(compressed)
  } else json(response, 200, visible)
}

function sendAcceptedRun(response: http.ServerResponse, run: AgentRun) {
  response.setHeader('X-Agent-Revision', agentRuntimes.revision())
  json(response, 202, browserAgentRun(run))
}

const server = http.createServer(async (request, response) => {
  applySecurityResponseHeaders(response)
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)
  if (url.pathname.startsWith('/api/') && !isAllowedLocalHostHeader(request.headers.host, port)) {
    json(response, 403, { message: '仅接受本机看板请求' })
    return
  }
  if (
    workspaceRestart.isRestarting() &&
    url.pathname.startsWith('/api/') &&
    !['/api/health', '/api/workspace/restart'].includes(url.pathname)
  ) {
    json(response, 503, { message: '后端正在重启，请等待连接恢复后重试。' })
    return
  }
  const mutation =
    request.method !== 'GET' &&
    request.method !== 'HEAD' &&
    url.pathname !== '/api/workspace/restart'
  if (mutation) pendingMutations++
  try {
    if (await servePluginCenter(request, response, url, pluginCenterDirectory)) return
    if (url.pathname.startsWith('/api/')) {
      try {
        assertIntegrationRequest(url.pathname, process.env, request.method)
      } catch (error) {
        json(response, 409, { message: (error as Error).message, code: 'PLUGIN_UNAVAILABLE' })
        return
      }
      if (await taskFlowWorkbenchRoute(request, response, url)) return
      if (await taskFlowBridgeRoute(request, response, url)) return
      if (await customPluginRoutes(request, response, url)) return
      if (await systemCatalogRoutes(request, response, url)) return
      if (await interfaceCenterRoutes(request, response, url)) return
      if (await browserConnectionRoute(request, response, url)) return
      if (await integrationRuntime.route(request, response, url)) return
      if (
        url.pathname === '/api/workspace/browse' ||
        url.pathname === '/api/workspace/select-directory'
      ) {
        const host = request.headers.host
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress || '') ||
          request.headers.origin !== `http://${host}`
        ) {
          json(response, 403, { message: '请从当前工作台选择文件夹' })
          return
        }
        await workspaceBrowserRoute(
          request,
          response,
          url.pathname.endsWith('/browse') ? 'browse' : 'select'
        )
        return
      }
      if (url.pathname === '/api/workspace/select') {
        await workspacePicker(request, response, port)
        return
      }
      if (url.pathname === '/api/workspace/terminal') {
        await workspaceTerminal(request, response, port)
        return
      }
      if (url.pathname === '/api/workspace/cursor') {
        await workspaceCursor(request, response, port)
        return
      }
      if (await projectWorkspaceRoutes(request, response, url)) return
      if (await projectLaunchRoutes(request, response, url)) return
      if (
        url.pathname === '/api/plugins' ||
        /^\/api\/plugins\/[^/]+\/(?:configure|test|state)$/.test(url.pathname)
      ) {
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress || '') ||
          ![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')
        ) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/plugins') {
          json(response, 200, { plugins: await integrationPlugins.list() })
          return
        }
        if (request.method !== 'POST' || url.pathname === '/api/plugins') {
          json(response, 405, { message: '请求方法不支持' })
          return
        }
        if (
          ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
            request.headers.origin || ''
          )
        ) {
          json(response, 403, { message: '请求来源不匹配' })
          return
        }
        const [, , , id, action] = url.pathname.split('/')
        if (
          action === 'state' &&
          (request.headers['x-delivery-confirmed'] !== 'yes' ||
            request.headers['content-type']?.split(';')[0] !== 'application/json')
        ) {
          json(response, 403, { message: '请在插件管理中确认状态变更' })
          return
        }
        try {
          const input = await body(request, 30_000)
          json(
            response,
            200,
            action === 'test'
              ? await integrationPlugins.test(id, input)
              : action === 'state'
                ? await integrationPlugins.state(id, input)
                : await integrationPlugins.save(id, input)
          )
        } catch (error) {
          json(response, 400, {
            message: error instanceof Error ? error.message : '插件配置操作失败'
          })
        }
        return
      }
      if (url.pathname === '/api/share/config') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET') {
          json(response, 200, readShareConfig())
          return
        }
        if (request.method === 'POST') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          json(
            response,
            200,
            await updateShareConfig((await body(request)) as Record<string, unknown>, sourceBackend)
          )
          return
        }
        json(response, 405, { message: '请求方法不支持' })
        return
      }
      if (url.pathname.startsWith('/api/projects/git/')) {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/snapshot') {
          json(response, 200, await readProjectGitSnapshot(url.searchParams.get('path') || ''))
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/tree') {
          json(
            response,
            200,
            await readProjectTree(
              url.searchParams.get('path') || '',
              url.searchParams.get('dir') || ''
            )
          )
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/code') {
          json(
            response,
            200,
            await readProjectCode(
              url.searchParams.get('path') || '',
              url.searchParams.get('file') || ''
            )
          )
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/projects/git/code') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          json(
            response,
            200,
            await saveProjectCode((await body(request, 13_000_000)) as Record<string, unknown>)
          )
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/diff') {
          json(
            response,
            200,
            await readProjectDiff(
              url.searchParams.get('path') || '',
              url.searchParams.get('file') || '',
              url.searchParams.get('staged') === 'true'
            )
          )
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/stash-diff') {
          json(
            response,
            200,
            await readProjectStashDiff(
              url.searchParams.get('path') || '',
              url.searchParams.get('stash') || ''
            )
          )
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/projects/git/commit-detail') {
          json(
            response,
            200,
            await readProjectCommitDetail(
              url.searchParams.get('path') || '',
              url.searchParams.get('sha') || ''
            )
          )
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/projects/git/merge-request/watch') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          json(
            response,
            200,
            await readProjectMergeRequestWatch(await body(request), { dataDirectory })
          )
          return
        }
        if (
          request.method === 'POST' &&
          [
            '/api/projects/git/merge-request/list',
            '/api/projects/git/merge-request/prepare',
            '/api/projects/git/merge-request/reconcile',
            '/api/projects/git/merge-request/create',
            '/api/projects/git/merge-request/title',
            '/api/projects/git/merge-request/description',
            '/api/projects/git/merge-request/merge'
          ].includes(url.pathname)
        ) {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          if (
            url.pathname.endsWith('/merge') &&
            request.headers['x-delivery-confirmed'] !== 'yes'
          ) {
            json(response, 403, { message: '请在合并请求面板确认合并代码' })
            return
          }
          if (
            (url.pathname.endsWith('/title') ||
              url.pathname.endsWith('/description') ||
              url.pathname.endsWith('/reconcile')) &&
            request.headers['x-delivery-confirmed'] !== 'yes'
          ) {
            json(response, 403, {
              message: url.pathname.endsWith('/reconcile')
                ? '请在合并请求面板确认执行平台核对'
                : url.pathname.endsWith('/description')
                  ? '请在合并请求列表确认同步变更摘要'
                  : '请在合并请求列表确认修改标题'
            })
            return
          }
          const input = (await body(request)) as Record<string, unknown>
          const operation = url.pathname.endsWith('/list')
            ? listProjectMergeRequests
            : url.pathname.endsWith('/merge')
              ? mergeProjectMergeRequest
              : url.pathname.endsWith('/title')
                ? updateProjectMergeRequestTitle
                : url.pathname.endsWith('/description')
                  ? updateProjectMergeRequestDescription
                  : url.pathname.endsWith('/reconcile')
                    ? reconcileProjectMergeRequest
                    : url.pathname.endsWith('/create')
                      ? createProjectMergeRequest
                      : prepareProjectMergeRequest
          json(response, 200, await operation(input, { dataDirectory }))
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/projects/git/action') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          const input = (await body(request)) as Record<string, unknown>
          const readOnlyOrRemoteMetaActions = new Set([
            'merge-preview',
            'promotion-targets',
            'test-remote',
            'fetch',
            'connect',
            'update-remote'
          ])
          if (
            !readOnlyOrRemoteMetaActions.has(String(input.action)) &&
            typeof input.path === 'string'
          ) {
            const repo = await readProjectGitSnapshot(input.path)
            if (!repo.isGit) {
              json(response, 400, { message: '当前目录不是可用的 Git 仓库。' })
              return
            }
            json(
              response,
              200,
              await agentRuntimes.withTeamWorkspace(
                repo.directory,
                `git-worktree:${randomUUID()}`,
                () => executeProjectGitAction({ ...input, path: repo.directory }, sourceBackend)
              )
            )
          } else json(response, 200, await executeProjectGitAction(input, sourceBackend))
          return
        }
        json(response, 404, { message: 'Git 操作接口不存在' })
        return
      }
      if (url.pathname === '/api/ports' || url.pathname === '/api/ports/action') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/ports') {
          json(
            response,
            200,
            await scanListeningPorts(parsePortList(url.searchParams.get('ports')), {
              readProjects: sourceBackend.readLocalProjects,
              root,
              dataDir: dataDirectory,
              selfPort: port,
              dedupe: true
            })
          )
          return
        }
        if (request.method === 'POST') {
          const origin = request.headers.origin
          // 端口动作可启动本机命令：只接受本机回环连接，并要求浏览器同源 Origin（局域网网关转发或无来源请求一律拒绝）。
          if (
            !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
              request.socket.remoteAddress || ''
            ) ||
            !origin ||
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(origin)
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          if (!request.headers['content-type']?.includes('application/json')) {
            json(response, 415, { message: '请发送 JSON' })
            return
          }
          const payload = (await body(request)) as PortActionRequest
          json(
            response,
            200,
            await executePortAction(payload, {
              readProjects: sourceBackend.readLocalProjects,
              root,
              dataDir: dataDirectory,
              selfPort: port,
              requestedPorts: parsePortList(payload.ports || url.searchParams.get('ports'))
            })
          )
          return
        }
        json(response, 405, { message: '请求方法不支持' })
        return
      }
      if (request.method === 'POST') {
        const origin = request.headers.origin
        if (origin && ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(origin)) {
          json(response, 403, { message: '请求来源不匹配' })
          return
        }
        if (!isExactJsonContentType(request.headers['content-type'])) {
          json(response, 415, { message: '请发送 JSON' })
          return
        }
      }
      if (url.pathname === '/api/workspace/restart') {
        await workspaceRestartRoute(request, response, port)
        return
      }
      if (await storageGovernanceRoutes(request, response, url)) return
      if (request.method === 'GET' && url.pathname === '/api/workspace/events') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (url.searchParams.get('probe') === '1') {
          json(response, 200, { ok: true })
          return
        }
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no'
        })
        trackSse(response)
        const writeEnvelope = (channelUrl: string, event: string, data: string, id?: string) => {
          if (response.destroyed) return
          response.write(
            `event: envelope\ndata: ${JSON.stringify({ url: channelUrl, event, data, ...(id ? { id } : {}) })}\n\n`
          )
        }
        const summaries = url.searchParams.get('agentRuns') === 'summaries'
        const runtimeChannel = `/api/agent-runtimes/events?updates=${summaries ? 'summaries' : 'runs'}`
        writeEnvelope(
          runtimeChannel,
          'ready',
          JSON.stringify({ revision: agentRuntimes.revision() })
        )
        writeEnvelope(
          '/api/agent-runtimes/team-tasks/events',
          'ready',
          JSON.stringify({ revision: agentTeams!.revision() })
        )
        writeEnvelope(
          '/api/workflow/events',
          'ready',
          JSON.stringify({ revision: service.revision() })
        )
        const runtimeStream = createAgentRuntimeStream(
          (frame) => {
            const match = /^id:\s*([^\n]+)\nevent:\s*([^\n]+)\ndata:\s*([\s\S]+?)\n\n$/.exec(frame)
            if (match) writeEnvelope(runtimeChannel, match[2]!, match[3]!, match[1]!)
          },
          true,
          summaries ? agentRuntimes.summarizeRun : undefined
        )
        const unsubRuntimes = agentRuntimes.subscribe(runtimeStream.update)
        const unsubTeams = agentTeams!.subscribe((event) => {
          writeEnvelope(
            '/api/agent-runtimes/team-tasks/events',
            event.type,
            JSON.stringify(event),
            String(event.eventId)
          )
        })
        const unsubWorkflow = service.subscribe((eventRevision) => {
          writeEnvelope(
            '/api/workflow/events',
            'refresh',
            JSON.stringify({ revision: eventRevision }),
            String(eventRevision)
          )
        })
        const heartbeat = setInterval(() => {
          if (!response.destroyed) response.write(': keepalive\n\n')
        }, 15_000)
        request.on('close', () => {
          clearInterval(heartbeat)
          runtimeStream.close()
          unsubRuntimes()
          unsubTeams()
          unsubWorkflow()
        })
        return
      }
      if (request.method === 'GET' && url.pathname === '/api/workspace/workbench-dismissals') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        const stored = await fs
          .readFile(path.join(dataDirectory, 'workbench-dismissals.json'), 'utf8')
          .catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return '[]'
            throw error
          })
        json(response, 200, { keys: z.array(z.string()).parse(JSON.parse(stored)) })
        return
      }
      if (url.pathname === '/api/deployments' || url.pathname.startsWith('/api/deployments/')) {
        await deploymentsRoute(request, response, port)
        return
      }
      if (url.pathname === '/api/refactor-integration') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET') {
          json(response, 200, integration.snapshot())
          return
        }
        if (request.method === 'POST') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          json(response, 200, await integration.update(await body(request)))
          return
        }
        json(response, 405, { message: '请求方法不支持' })
        return
      }
      if (await workspaceTodoRoutes(request, response, url)) return
      if (await overseasRequirementRoutes(request, response, url)) return
      if (await workspaceReportRoutes(request, response, url)) return
      if (url.pathname.startsWith('/api/integration-wecom')) {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (
          request.method === 'POST' &&
          ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
            request.headers.origin || ''
          )
        ) {
          json(response, 403, { message: '请求来源不匹配' })
          return
        }
        if (
          url.pathname === '/api/integration-wecom/messages/history' &&
          request.method === 'GET'
        ) {
          json(response, 200, wecomIntegration.messageHistory())
          return
        }
        if (url.pathname === '/api/integration-wecom/messages/library') {
          if (request.method === 'GET') {
            json(response, 200, wecomIntegration.messageLibrary())
            return
          }
          if (request.method === 'POST') {
            json(response, 200, await wecomIntegration.saveMessage(await body(request, 60_000)))
            return
          }
        }
        if (
          url.pathname === '/api/integration-wecom/messages/library/delete' &&
          request.method === 'POST'
        ) {
          json(response, 200, await wecomIntegration.deleteMessage(await body(request, 1000)))
          return
        }
        if (
          url.pathname === '/api/integration-wecom/messages/preview' &&
          request.method === 'POST'
        ) {
          json(response, 200, wecomIntegration.messagePreview(await body(request, 60_000)))
          return
        }
        if (
          url.pathname === '/api/integration-wecom/messages/preview-parts' &&
          request.method === 'POST'
        ) {
          json(response, 200, wecomIntegration.messagePartsPreview(await body(request, 100_000)))
          return
        }
        if (url.pathname === '/api/integration-wecom/messages/send' && request.method === 'POST') {
          if (request.headers['x-delivery-confirmed'] !== 'yes') {
            json(response, 403, { message: '请先预览并确认发送到企业微信群' })
            return
          }
          json(response, 200, await wecomIntegration.sendMessage(await body(request, 60_000)))
          return
        }
        if (
          url.pathname === '/api/integration-wecom/messages/send-parts' &&
          request.method === 'POST'
        ) {
          if (request.headers['x-delivery-confirmed'] !== 'yes') {
            json(response, 403, { message: '请先预览并确认分段发送到企业微信群' })
            return
          }
          json(response, 200, await wecomIntegration.sendMessageParts(await body(request, 100_000)))
          return
        }
        if (url.pathname === '/api/integration-wecom/reconcile' && request.method === 'POST') {
          if (request.headers['x-delivery-confirmed'] !== 'yes') {
            json(response, 403, { message: '请先核对群内送达情况并确认解除待确认状态' })
            return
          }
          json(response, 200, await wecomIntegration.reconcileUnknown(await body(request, 10_000)))
          return
        }
        if (url.pathname === '/api/integration-wecom/config') {
          if (request.method === 'GET') {
            json(response, 200, wecomIntegration.config())
            return
          }
          if (request.method === 'POST') {
            json(response, 200, await wecomIntegration.configure(await body(request, 30_000)))
            return
          }
        }
        if (url.pathname === '/api/integration-wecom/reports' && request.method === 'GET') {
          json(response, 200, wecomIntegration.history(url.searchParams.get('interfaceId') || ''))
          return
        }
        if (url.pathname === '/api/integration-wecom/preview' && request.method === 'POST') {
          json(response, 200, wecomIntegration.preview(await body(request, 60_000)))
          return
        }
        if (url.pathname === '/api/integration-wecom/send' && request.method === 'POST') {
          if (request.headers['x-delivery-confirmed'] !== 'yes') {
            json(response, 403, { message: '请先预览并确认发送到企业微信群' })
            return
          }
          json(response, 200, await wecomIntegration.send(await body(request, 60_000)))
          return
        }
        json(response, 405, { message: '请求方法不支持' })
        return
      }
      if (url.pathname === '/api/apex-bff-review') {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (request.method === 'GET') {
          json(response, 200, apexBffReview.snapshot())
          return
        }
        if (request.method === 'POST') {
          if (
            ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
              request.headers.origin || ''
            )
          ) {
            json(response, 403, { message: '请求来源不匹配' })
            return
          }
          json(response, 200, await apexBffReview.update(await body(request, 50_000)))
          return
        }
        json(response, 405, { message: '请求方法不支持' })
        return
      }
      if (url.pathname.startsWith('/api/cli-executor')) {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (
          request.method === 'POST' &&
          (![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
            request.headers.origin || ''
          ) ||
            request.headers['x-delivery-confirmed'] !== 'yes')
        ) {
          json(response, 403, { message: '请在当前面板确认 CLI 执行操作' })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/cli-executor') {
          json(response, 200, await cliQueue.dashboard())
          return
        }
        if (
          request.method === 'POST' &&
          ['/api/cli-executor/start', '/api/cli-executor/pause'].includes(url.pathname)
        ) {
          z.object({})
            .strict()
            .parse(await body(request))
          const starting = url.pathname.endsWith('/start')
          const state = await (starting ? cliQueue.start() : cliQueue.pause())
          json(response, 200, {
            ...state,
            message: starting
              ? 'Codex CLI 队列已启动，仅领取已授权任务'
              : '已暂停新任务领取，正在执行的任务会继续完成'
          })
          return
        }
        json(response, 404, { message: 'CLI 执行接口不存在' })
        return
      }
      if (url.pathname.startsWith('/api/agent-runtimes')) {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (
          request.method === 'POST' &&
          (![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
            request.headers.origin || ''
          ) ||
            request.headers['x-delivery-confirmed'] !== 'yes')
        ) {
          json(response, 403, { message: '请在当前面板确认本机 Agent 操作' })
          return
        }
        if (await groupChatRoutes(request, response, url)) return
        if (await teamRoutes(request, response, url)) return
        if (url.pathname === '/api/agent-runtimes/refactor-control' && request.method === 'GET') {
          json(response, 200, await refactorControl.dashboard())
          return
        }
        if (url.pathname.startsWith('/api/agent-runtimes/refactor-control/')) {
          const action = url.pathname.slice('/api/agent-runtimes/refactor-control/'.length)
          if (action === 'workspace' && request.method === 'GET') {
            json(response, 200, await refactorWorkspace.snapshot())
            return
          }
          if (action === 'workspace/import' && request.method === 'POST') {
            json(
              response,
              200,
              await refactorWorkspace.importDocument(await body(request, 57_000_000))
            )
            return
          }
          if (action === 'workspace/bind' && request.method === 'POST') {
            json(response, 200, await refactorWorkspace.bind(await body(request)))
            return
          }
          if (action === 'workspace/projects' && request.method === 'GET') {
            json(response, 200, await refactorWorkspace.projects.snapshot())
            return
          }
          if (action === 'workspace/projects' && request.method === 'POST') {
            json(response, 200, await refactorWorkspace.projects.configure(await body(request)))
            return
          }
          if (action === 'workspace/projects/start' && request.method === 'POST') {
            json(response, 202, await refactorWorkspace.projects.start(await body(request)))
            return
          }
          const document = action.match(
            /^workspace\/documents\/([a-f0-9-]{36})\/(original|export)$/
          )
          if (document && request.method === 'GET') {
            const format = document[2] as 'original' | 'export'
            const filename = await refactorWorkspace.download(
              document[1],
              format,
              url.searchParams.get('jobId') ?? undefined
            )
            const downloadName = encodeURIComponent(
              refactorWorkspace.downloadName(document[1], format)
            ).replace(
              /['()*]/g,
              (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
            )
            response.writeHead(200, {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': `attachment; filename="refactor-${document[2]}.xlsx"; filename*=UTF-8''${downloadName}`,
              'Cache-Control': 'no-store'
            })
            createReadStream(filename).pipe(response)
            return
          }
          const handlers: Record<string, (input: unknown) => Promise<unknown>> = {
            config: refactorControl.configure,
            preview: refactorControl.preview,
            start: refactorControl.start,
            branches: refactorControl.branches
          }
          if (request.method === 'POST' && handlers[action]) {
            json(
              response,
              action === 'start' ? 202 : 200,
              await handlers[action](await body(request))
            )
            return
          }
          const stopJob = action.match(/^jobs\/([a-f0-9-]{36})\/stop$/)
          if (request.method === 'POST' && stopJob) {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 200, await refactorControl.stop(stopJob[1]))
            return
          }
          const artifact = action.match(/^artifacts\/([a-f0-9-]{36})\/(.+)$/)
          if (request.method === 'GET' && (artifact || action === 'source-artifact')) {
            const file = artifact
              ? await refactorControl.artifact(artifact[1], decodeURIComponent(artifact[2]))
              : await refactorControl.sourceArtifact(
                  z.string().max(2000).parse(url.searchParams.get('file'))
                )
            const mime: Record<string, string> = {
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.webp': 'image/webp',
              '.html': 'text/html; charset=utf-8',
              '.json': 'application/json; charset=utf-8',
              '.pdf': 'application/pdf'
            }
            response.writeHead(200, {
              'Content-Type': mime[path.extname(file).toLowerCase()] || 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store',
              'Content-Security-Policy':
                "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
              'X-Content-Type-Options': 'nosniff'
            })
            createReadStream(file).pipe(response)
            return
          }
          if (request.method === 'GET' && action === 'export') {
            const input = z
              .object({ format: z.enum(['md', 'json']), modules: z.string().max(600).default('') })
              .parse(Object.fromEntries(url.searchParams))
            const output = await refactorControl.export(
              input.format,
              input.modules.split(',').filter(Boolean)
            )
            response.writeHead(200, {
              'Content-Type':
                input.format === 'json'
                  ? 'application/json; charset=utf-8'
                  : 'text/markdown; charset=utf-8',
              'Cache-Control': 'no-store',
              'Content-Disposition': `attachment; filename="refactor-report.${input.format}"`
            })
            response.end(output)
            return
          }
          json(response, 404, { message: '重构管理接口不存在' })
          return
        }
        if (
          url.pathname === '/api/agent-runtimes/desktop-accounts' ||
          url.pathname.startsWith('/api/agent-runtimes/desktop-accounts/')
        ) {
          await desktopAccountRoute(request, response, port)
          return
        }
        if (
          url.pathname === '/api/agent-runtimes/cursor-accounts' ||
          url.pathname.startsWith('/api/agent-runtimes/cursor-accounts/')
        ) {
          await accountRoutes.cursor(request, response, port)
          return
        }
        if (
          url.pathname === '/api/agent-runtimes/accounts' ||
          url.pathname.startsWith('/api/agent-runtimes/accounts/')
        ) {
          const provider = url.pathname.split('/')[4]
          if (!accountProviders.includes(provider as AccountProvider)) {
            json(response, 404, { message: '账号平台不存在' })
            return
          }
          await accountRoutes[provider as AccountProvider](request, response, port)
          return
        }
        if (url.pathname === '/api/agent-runtimes/recovery') {
          if (request.method === 'GET') {
            json(response, 200, { runs: agentRuntimes.recoveryRuns() })
            return
          }
          if (request.method === 'POST') {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 200, { runs: await agentRuntimes.reconcileRecovery() })
            return
          }
        }
        if (url.pathname === '/api/agent-runtimes/translate' && request.method === 'POST') {
          const controller = new AbortController()
          const abort = () => {
            if (!response.writableEnded) controller.abort()
          }
          response.once('close', abort)
          try {
            json(
              response,
              200,
              await agentTranslate.translate(await body(request, 100_000), controller.signal)
            )
          } finally {
            response.off('close', abort)
          }
          return
        }
        if (url.pathname.startsWith('/api/agent-runtimes/jira-dev/')) {
          const action = url.pathname.slice('/api/agent-runtimes/jira-dev/'.length)
          if (request.method === 'GET' && action === 'automation-previews') {
            const workflow = url.searchParams.get('workflow')
            if (workflow !== 'jira' && workflow !== 'requirement') {
              json(response, 400, { message: '请选择研发任务类型' })
              return
            }
            const automation = await sourceBackend.readAutomation()
            const byIssue = new Map<string, JiraDevScanPreview>()
            for (const run of automation.runs)
              for (const preview of run.jiraDevPreviews || []) {
                if (preview.workflow === workflow && !byIssue.has(preview.issueKey))
                  byIssue.set(preview.issueKey, preview)
              }
            json(response, 200, {
              previews: [...byIssue.values()].slice(0, 100),
              error: automation.lastRun?.jiraDevPreviewError
            })
            return
          }
          if (request.method === 'GET' && action === 'tasks') {
            json(response, 200, { tasks: await jiraDev.list() })
            return
          }
          if (request.method === 'GET' && action === 'connection') {
            json(response, 200, await jiraDev.connection())
            return
          }
          if (action === 'sync' && request.method === 'GET') {
            json(response, 200, await jiraDevSync.status())
            return
          }
          if (action === 'sync' && request.method === 'POST') {
            json(response, 200, await jiraDevSync.sync(await body(request)))
            return
          }
          const document = action.match(/^requirement-document\/([0-9a-f-]{36})\/(review|design)$/)
          if (request.method === 'GET' && document) {
            const phase = document[2] === 'review' ? 'review' : 'design'
            const markdown = await jiraDev.requirementDocument(document[1]!, phase)
            response.writeHead(200, {
              'Content-Type': 'text/markdown; charset=utf-8',
              'Content-Disposition': `attachment; filename="requirement-${phase}.md"`,
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff'
            })
            response.end(markdown)
            return
          }
          const handlers: Record<string, (input: unknown) => Promise<unknown>> = {
            'requirement-prepare': jiraDev.prepareRequirementDocument,
            issue: jiraDev.readIssue,
            versions: jiraDev.versions,
            scan: jiraDev.scan,
            'project-status': jiraDev.projectStatus,
            preferences: jiraDev.preferences,
            'preferences/save': jiraDev.savePreferences,
            prepare: jiraDev.prepare,
            apply: jiraDev.apply,
            check: jiraDev.check,
            start: jiraDev.start,
            task: jiraDev.task,
            'automation-reconcile': async (input) => {
              if (!jiraDevAutomation) throw new Error('自动交付服务尚未就绪')
              const automationDelivery = await jiraDevAutomation.reconcile(input)
              const taskId = (input as { taskId?: string })?.taskId
              return taskId ? await jiraDev.task({ taskId }) : { automationDelivery }
            }
          }
          if (request.method === 'POST' && handlers[action]) {
            json(response, 200, await handlers[action](await body(request)))
            return
          }
          json(response, 404, { message: 'Jira 研发接口不存在' })
          return
        }
        if (url.pathname === '/api/agent-runtimes/jira-fix/resolve' && request.method === 'POST') {
          const input = z
            .object({ issueKey: jiraReferenceSchema })
            .strict()
            .parse(await body(request))
          json(response, 200, await jiraFix.resolve(input.issueKey))
          return
        }
        if (url.pathname === '/api/agent-runtimes/jira-fix') {
          if (request.method === 'GET') {
            json(response, 200, {
              records: jiraFix
                .list()
                .map((record) => ({ ...record, handoff: jiraFixHandoff.state(record.id) }))
            })
            return
          }
          if (request.method === 'POST') {
            json(response, 202, jiraFix.start(await body(request)))
            return
          }
        }
        const reconcileJiraFixRecord = url.pathname.match(
          /^\/api\/agent-runtimes\/jira-fix\/([0-9a-f-]{36})\/reconcile$/
        )
        if (reconcileJiraFixRecord && request.method === 'POST') {
          json(
            response,
            200,
            await jiraFix.reconcileUncertain(reconcileJiraFixRecord[1], await body(request))
          )
          return
        }
        const draft = url.pathname.match(
          /^\/api\/agent-runtimes\/jira-fix\/([0-9a-f-]{36})\/handoff\/draft$/
        )
        if (draft && request.method === 'POST') {
          const controller = new AbortController()
          const abort = () => {
            if (!response.writableEnded) controller.abort()
          }
          response.once('close', abort)
          try {
            json(
              response,
              200,
              await jiraFixHandoff.generate(draft[1], await body(request), controller.signal)
            )
          } finally {
            response.off('close', abort)
          }
          return
        }
        const statusChange = url.pathname.match(
          /^\/api\/agent-runtimes\/jira-fix\/([0-9a-f-]{36})\/handoff\/status$/
        )
        if (statusChange && request.method === 'POST') {
          json(
            response,
            200,
            await jiraFixHandoff.applyStatus(statusChange[1], await body(request))
          )
          return
        }
        const reconcileHandoff = url.pathname.match(
          /^\/api\/agent-runtimes\/jira-fix\/([0-9a-f-]{36})\/handoff\/reconcile$/
        )
        if (reconcileHandoff && request.method === 'POST') {
          json(
            response,
            200,
            await jiraFixHandoff.reconcile(reconcileHandoff[1], await body(request))
          )
          return
        }
        const handoff = url.pathname.match(
          /^\/api\/agent-runtimes\/jira-fix\/([0-9a-f-]{36})\/handoff$/
        )
        if (handoff) {
          if (request.method === 'GET') {
            json(response, 200, await jiraFixHandoff.context(handoff[1]))
            return
          }
          if (request.method === 'POST') {
            json(response, 200, await jiraFixHandoff.submit(handoff[1], await body(request)))
            return
          }
        }
        if (url.pathname === '/api/agent-runtimes/requirement-development') {
          if (request.method === 'GET') {
            json(response, 200, { records: requirementDevelopment.list() })
            return
          }
          if (request.method === 'POST') {
            json(response, 202, await requirementDevelopment.start(await body(request)))
            return
          }
        }
        const reconcileRequirementRecord = url.pathname.match(
          /^\/api\/agent-runtimes\/requirement-development\/([0-9a-f-]{36})\/reconcile$/
        )
        if (reconcileRequirementRecord && request.method === 'POST') {
          json(
            response,
            200,
            await requirementDevelopment.reconcileUncertain(
              reconcileRequirementRecord[1],
              await body(request)
            )
          )
          return
        }
        const removeRequirementRecord = url.pathname.match(
          /^\/api\/agent-runtimes\/requirement-development\/([0-9a-f-]{36})\/delete$/
        )
        if (removeRequirementRecord && request.method === 'POST') {
          z.object({})
            .strict()
            .parse(await body(request))
          json(response, 200, await requirementDevelopment.remove(removeRequirementRecord[1]))
          return
        }
        if (url.pathname === '/api/agent-runtimes/delivery-acceptance') {
          if (request.method === 'GET') {
            json(response, 200, { records: deliveryAcceptance.list() })
            return
          }
          if (request.method === 'POST') {
            const saved = await deliveryAcceptance.save(await body(request))
            await agentTeams?.onAcceptance(saved)
            const teamTask = agentTeams
              ?.list()
              .find(
                (task) => (task.legacyAcceptanceRecordId || `team:${task.id}`) === saved.recordId
              )
            if (teamTask && saved.decision === 'accepted')
              void teamGovernance.drafts.generate(teamTask.id).catch((error) =>
                agentTeams?.ledger.recordEvent(teamTask.id, 'workflow.report_blocked', {
                  reason: error instanceof Error ? error.message : String(error)
                })
              )
            json(response, 200, saved)
            return
          }
        }
        const requirementProgress = url.pathname.match(
          /^\/api\/agent-runtimes\/requirement-development\/([0-9a-f-]{36})\/progress(\/import)?$/
        )
        if (requirementProgress && request.method === 'POST') {
          const [, id, importing] = requirementProgress
          json(
            response,
            200,
            importing
              ? await requirementDevelopment.importProgress(id, await body(request))
              : await requirementDevelopment.updateProgress(id, await body(request))
          )
          return
        }
        if (url.pathname === '/api/agent-runtimes/obsidian/config') {
          if (request.method === 'GET') {
            json(response, 200, await agentNotes.config())
            return
          }
          if (request.method === 'POST') {
            const input = z
              .object({ path: z.string().trim().max(1000) })
              .strict()
              .parse(await body(request))
            json(response, 200, await agentNotes.configure(input.path))
            return
          }
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/obsidian/folders') {
          json(response, 200, await agentNotes.folders())
          return
        }
        if (url.pathname === '/api/agent-runtimes/obsidian/notes') {
          if (request.method === 'GET') {
            const input = z
              .object({ q: z.string().trim().max(200).default('') })
              .parse(Object.fromEntries(url.searchParams))
            json(response, 200, await agentNotes.search(input.q))
            return
          }
          if (request.method === 'POST') {
            const input = z
              .object({
                filename: z.string().min(1).max(180),
                content: z.string().min(1).max(256_000),
                vaultId: z.string().regex(/^[a-f0-9]{16}$/),
                folder: z.string().max(1000).default('')
              })
              .strict()
              .parse(await body(request))
            json(
              response,
              201,
              await agentNotes.create(input.filename, input.content, input.vaultId, input.folder)
            )
            return
          }
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/obsidian/note') {
          const input = z
            .object({ reference: z.string().min(1).max(2000) })
            .parse(Object.fromEntries(url.searchParams))
          json(response, 200, await agentNotes.read(input.reference))
          return
        }
        const agentAttachment = url.pathname.match(
          /^\/api\/agent-runtimes\/attachments\/([0-9a-f-]{36})$/
        )
        if (request.method === 'GET' && agentAttachment) {
          const item = await agentAttachments.read(agentAttachment[1])
          response.writeHead(200, {
            'Content-Type': item.attachment.mimeType,
            'Content-Length': item.content.length,
            ...(isAgentImageAttachment(item.attachment)
              ? {}
              : {
                  'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(item.attachment.name)}`
                }),
            'Cache-Control': 'private, max-age=3600',
            'X-Content-Type-Options': 'nosniff'
          })
          response.end(item.content)
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/agent-runtimes/attachments') {
          const input = agentAttachmentUploadSchema.parse(
            await body(request, maxAgentAttachmentBase64Length + 100_000)
          )
          json(response, 201, await agentAttachments.upload(input))
          return
        }
        const removeAgentAttachment = url.pathname.match(
          /^\/api\/agent-runtimes\/attachments\/([0-9a-f-]{36})\/delete$/
        )
        if (request.method === 'POST' && removeAgentAttachment) {
          z.object({})
            .strict()
            .parse(await body(request))
          await agentAttachments.remove([removeAgentAttachment[1]])
          json(response, 200, { deleted: true })
          return
        }
        if (
          request.method === 'GET' &&
          url.pathname === '/api/agent-runtimes' &&
          url.searchParams.get('status') === '0'
        ) {
          const snapshot =
            url.searchParams.get('view') === 'conversations'
              ? agentRuntimes.conversationSnapshot()
              : agentRuntimes.snapshot()
          await sendAgentSnapshot(request, response, snapshot)
          return
        }
        if (
          request.method === 'GET' &&
          (url.pathname === '/api/agent-runtimes' || url.pathname === '/api/agent-runtimes/status')
        ) {
          const force = url.searchParams.get('refresh') === '1'
          const statusVersion = agentRuntimes.runtimeStatusVersion()
          const [, codexUsage, savedPlanUsage, cursorUsage, claudeUsage, antigravityUsage] =
            await Promise.all([
              agentRuntimes.runtimeStatuses(force),
              readCodexUsage(force),
              readCodexPlanUsage?.(force, String(statusVersion)),
              readCursorUsage(force),
              readClaudeUsage(force),
              readAntigravityUsage(force, String(statusVersion))
            ])
          const { apiUsage, ...codexPlanUsage } = codexUsage
          const status = agentRuntimes.runtimeStatusResult(statusVersion, {
            codexUsage:
              savedPlanUsage && !savedPlanUsage.accountIsActive ? savedPlanUsage : codexPlanUsage,
            apiUsage: apiUsage || {
              available: false,
              checkedAt: codexUsage.checkedAt,
              message: codexUsage.message?.includes('API 密钥')
                ? '当前 API 密钥未返回可读取的 API 额度'
                : 'API 额度暂不可用'
            },
            cursorUsage,
            claudeUsage,
            antigravityUsage
          })
          if (
            status.runtimeStatusVersion === statusVersion &&
            codexUsage.errorKind === 'authentication'
          ) {
            status.runtimes = status.runtimes.map((runtime) =>
              runtime.provider === 'codex' && runtime.ready
                ? {
                    ...runtime,
                    ready: false,
                    authenticated: false,
                    message: codexUsage.message || runtime.message
                  }
                : runtime
            )
          }
          if (url.pathname.endsWith('/status')) json(response, 200, status)
          else
            await sendAgentSnapshot(request, response, { ...agentRuntimes.snapshot(), ...status })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/events') {
          response.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no'
          })
          trackSse(response)
          const currentRevision = agentRuntimes.revision()
          response.write(
            `id: ${currentRevision}\nevent: ready\ndata: ${JSON.stringify({ revision: currentRevision })}\n\n`
          )
          const lastRevision = Number(request.headers['last-event-id'] || 0)
          if (Number.isFinite(lastRevision) && lastRevision > 0 && lastRevision < currentRevision) {
            response.write(
              `id: ${currentRevision}\nevent: refresh\ndata: ${JSON.stringify({ revision: currentRevision, recovered: true })}\n\n`
            )
          }
          const updates = url.searchParams.get('updates')
          const stream = createAgentRuntimeStream(
            (frame) => {
              if (!response.destroyed) response.write(frame)
            },
            updates === 'runs' || updates === 'summaries',
            updates === 'summaries' ? agentRuntimes.summarizeRun : undefined
          )
          const unsubscribe = agentRuntimes.subscribe(stream.update)
          const heartbeat = setInterval(() => {
            if (!response.destroyed) response.write(': keepalive\n\n')
          }, 15_000)
          request.on('close', () => {
            clearInterval(heartbeat)
            stream.close()
            unsubscribe()
          })
          return
        }
        if (
          request.method === 'POST' &&
          url.pathname === '/api/agent-runtimes/codex-sessions/sync'
        ) {
          z.object({})
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.syncCodexSessions())
          return
        }
        const codexSession = url.pathname.match(
          /^\/api\/agent-runtimes\/codex-sessions\/([0-9a-f-]{36})$/
        )
        if (request.method === 'GET' && codexSession) {
          json(
            response,
            200,
            await agentRuntimes.codexSession(codexSession[1], url.searchParams.get('fresh') === '1')
          )
          return
        }
        const resumeCodexSession = url.pathname.match(
          /^\/api\/agent-runtimes\/codex-sessions\/([0-9a-f-]{36})\/resume$/
        )
        if (request.method === 'POST' && resumeCodexSession) {
          const input = agentResumeSchema.parse(await body(request))
          sendAcceptedRun(
            response,
            await agentRuntimes.resumeCodexSession(
              resumeCodexSession[1],
              input.objective,
              input.model,
              input.reasoningEffort,
              input.attachmentIds,
              input.accessMode,
              input.serviceTier
            )
          )
          return
        }
        const removeCodexSession = url.pathname.match(
          /^\/api\/agent-runtimes\/codex-sessions\/([0-9a-f-]{36})\/delete$/
        )
        if (request.method === 'POST' && removeCodexSession) {
          z.object({})
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.removeCodexSession(removeCodexSession[1]))
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/files') {
          const input = z
            .object({
              workspacePath: z.string().trim().min(1).max(1000),
              q: z.string().trim().max(200).default('')
            })
            .parse(Object.fromEntries(url.searchParams))
          json(response, 200, await agentRuntimes.workspaceFiles(input.workspacePath, input.q))
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/mentions') {
          const input = z
            .object({
              workspacePath: z.string().trim().max(1000),
              provider: z.enum(['codex', 'cursor', 'claude', 'kiro', 'antigravity']),
              q: z.string().trim().max(200).default(''),
              scope: z.literal('skills').optional()
            })
            .parse(Object.fromEntries(url.searchParams))
          if (input.scope === 'skills') {
            const workspacePath = input.workspacePath
              ? (await resolveWorkspace(input.workspacePath)).workspacePath
              : ''
            const skills =
              input.provider === 'codex' ? await listCodexSkills(workspacePath, input.q) : []
            json(response, 200, { skills })
            return
          }
          if (!input.workspacePath) {
            json(response, 400, { message: '请选择工作区后搜索文件或代码' })
            return
          }
          const parsedMention = parseMentionGroundingQuery(input.q)
          const effectiveFileQuery = parsedMention.scope === 'all' ? input.q : parsedMention.term
          const files = await agentRuntimes.workspaceFiles(input.workspacePath, effectiveFileQuery)
          const [skills, grounding] = await Promise.all([
            input.provider === 'codex' && parsedMention.scope === 'all'
              ? listCodexSkills(files.workspacePath, input.q)
              : [],
            searchWorkspaceMentionGrounding(files.workspacePath, input.q)
          ])
          json(response, 200, {
            workspacePath: files.workspacePath,
            files: parsedMention.scope === 'all' ? files.files : [],
            skills,
            folders: grounding.folders,
            symbols: grounding.symbols
          })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/knowledge') {
          const input = z
            .object({
              workspacePath: z.string().trim().min(1).max(1000),
              provider: z.enum(['codex', 'cursor', 'claude', 'kiro', 'antigravity']),
              q: z.string().trim().max(200).default('')
            })
            .parse(Object.fromEntries(url.searchParams))
          const [files, contents, skills] = await Promise.all([
            agentRuntimes.workspaceFiles(input.workspacePath, input.q),
            agentRuntimes.workspaceKnowledge(input.workspacePath, input.q),
            input.provider === 'codex' ? listCodexSkills(input.workspacePath, input.q) : []
          ])
          json(response, 200, { ...files, ...contents, skills })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/agent-runtimes/branches') {
          const input = z
            .object({ workspacePath: z.string().trim().min(1).max(1000) })
            .parse(Object.fromEntries(url.searchParams))
          json(response, 200, await agentRuntimes.workspaceBranches(input.workspacePath))
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/agent-runtimes/models') {
          json(
            response,
            201,
            await agentRuntimes.addCustomModel(agentCustomModelSchema.parse(await body(request)))
          )
          return
        }
        const agentModel = url.pathname.match(
          /^\/api\/agent-runtimes\/models\/([0-9a-f-]{36})\/delete$/
        )
        if (request.method === 'POST' && agentModel) {
          z.object({})
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.removeCustomModel(agentModel[1]))
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/agent-runtimes/runs') {
          sendAcceptedRun(
            response,
            await agentRuntimes.start(agentStartSchema.parse(await body(request)))
          )
          return
        }
        if (
          request.method === 'POST' &&
          url.pathname === '/api/agent-runtimes/conversation-ids/migrate'
        ) {
          const input = z
            .object({
              assignments: z
                .array(
                  z
                    .object({
                      runId: z.string().uuid(),
                      conversationId: z.string().uuid(),
                      codexTurnId: z.string().uuid().optional()
                    })
                    .strict()
                )
                .min(1)
                .max(100)
            })
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.migrateConversationIds(input.assignments))
          return
        }
        const prepareIsolation = url.pathname.match(
          /^\/api\/agent-runtimes\/conversations\/([0-9a-f-]{36})\/prepare-isolation$/
        )
        if (request.method === 'POST' && prepareIsolation) {
          const input = z
            .object({ preparedWorkspacePath: z.string().trim().min(1).max(1000).optional() })
            .strict()
            .parse(await body(request))
          json(
            response,
            200,
            await agentRuntimes.prepareConversationIsolation(
              prepareIsolation[1],
              input.preparedWorkspacePath
            )
          )
          return
        }
        const spawnAgentTask = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/spawn$/
        )
        if (request.method === 'POST' && spawnAgentTask) {
          json(
            response,
            202,
            await agentRuntimes.spawn(
              spawnAgentTask[1],
              agentSpawnSchema.parse(await body(request))
            )
          )
          return
        }
        const orchestrateAgentTask = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/orchestrate$/
        )
        if (request.method === 'POST' && orchestrateAgentTask) {
          const input = (await body(request)) as { templateId?: unknown }
          json(
            response,
            202,
            input?.templateId === 'engineering' || input?.templateId === 'frontend'
              ? await agentRuntimes.startTeamWorkflow(
                  orchestrateAgentTask[1],
                  agentTeamWorkflowSchema.parse(input)
                )
              : await agentRuntimes.orchestrate(
                  orchestrateAgentTask[1],
                  agentTaskWorkflowSchema.parse(input)
                )
          )
          return
        }
        const decideAgentWorkflow = url.pathname.match(
          /^\/api\/agent-runtimes\/workflows\/([0-9a-f-]{36})\/decision$/
        )
        if (request.method === 'POST' && decideAgentWorkflow) {
          const input = agentWorkflowDecisionSchema.parse(await body(request))
          json(
            response,
            200,
            await agentRuntimes.decideWorkflow(
              decideAgentWorkflow[1],
              input.action,
              input.requestId
            )
          )
          return
        }
        const runDetails = url.pathname.match(/^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})$/i)
        if (request.method === 'GET' && runDetails) {
          const run = agentRuntimes.getRun(runDetails[1])
          if (!run) {
            json(response, 404, { message: '找不到该运行记录' })
            return
          }
          response.setHeader('X-Agent-Revision', agentRuntimes.revision())
          const conversationId = agentRuntimes.summarizeRun(run).conversationId
          json(response, 200, browserAgentRun({ ...run, conversationId }))
          return
        }
        const runContext = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/context-usage$/
        )
        if (request.method === 'GET' && runContext) {
          json(response, 200, {
            context: (await agentRuntimes.getRunContextUsage(runContext[1])) || null
          })
          return
        }
        const previewAgentFile = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/preview-file$/
        )
        if (request.method === 'GET' && previewAgentFile) {
          const input = z
            .object({ path: z.string().min(1).max(2000) })
            .strict()
            .parse(Object.fromEntries(url.searchParams))
          json(
            response,
            200,
            await agentRuntimes.previewChangedFile(previewAgentFile[1], input.path)
          )
          return
        }
        const downloadAgentFile = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/download-file$/
        )
        if (request.method === 'GET' && downloadAgentFile) {
          const input = z
            .object({ path: z.string().min(1).max(2000) })
            .strict()
            .parse(Object.fromEntries(url.searchParams))
          const file = await agentRuntimes.downloadChangedFile(downloadAgentFile[1], input.path)
          response.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': file.size,
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff'
          })
          const stream = createReadStream(file.path)
          stream.on('error', () => response.destroy())
          response.on('close', () => stream.destroy())
          stream.pipe(response)
          return
        }
        const openAgentFile = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/open-file$/
        )
        if (request.method === 'POST' && openAgentFile) {
          const input = z
            .object({ path: z.string().trim().min(1).max(1000) })
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.openChangedFile(openAgentFile[1], input.path))
          return
        }
        const revealAgentFile = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/reveal-file$/
        )
        if (request.method === 'POST' && revealAgentFile) {
          const input = z
            .object({ path: z.string().trim().min(1).max(1000) })
            .strict()
            .parse(await body(request))
          json(response, 200, await agentRuntimes.revealChangedFile(revealAgentFile[1], input.path))
          return
        }
        const openAgentFileInBrowser = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/open-browser$/
        )
        if (request.method === 'POST' && openAgentFileInBrowser) {
          const input = z
            .object({ path: z.string().trim().min(1).max(1000) })
            .strict()
            .parse(await body(request))
          json(
            response,
            200,
            await agentRuntimes.openChangedFileInBrowser(openAgentFileInBrowser[1], input.path)
          )
          return
        }
        const agentRun = url.pathname.match(
          /^\/api\/agent-runtimes\/runs\/([0-9a-f-]{36})\/(stop|pause-edit|revise|steer|resume|fork|retry|delete)$/
        )
        if (request.method === 'POST' && agentRun) {
          const [, id, action] = agentRun
          if (action === 'delete') {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 200, await agentRuntimes.removeQueuedRun(id))
            return
          }
          if (action === 'pause-edit') {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 200, await agentRuntimes.pauseForEdit(id))
            return
          }
          if (action === 'revise') {
            const input = z
              .object({
                objective: z.string().max(200_000),
                cursorTrustPath: z.string().trim().min(1).max(1000).optional()
              })
              .strict()
              .parse(await body(request))
            json(
              response,
              202,
              await agentRuntimes.revise(id, input.objective, input.cursorTrustPath)
            )
            return
          }
          if (action === 'stop') {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 202, await agentRuntimes.stop(id))
            return
          }
          if (action === 'steer') {
            z.object({})
              .strict()
              .parse(await body(request))
            json(response, 202, await agentRuntimes.steer(id))
            return
          }
          if (action === 'retry') {
            const input = z
              .object({
                cursorTrustPath: z.string().trim().min(1).max(1000).optional(),
                mode: z.enum(['agent', 'plan', 'ask']).optional(),
                accessMode: agentAccessSchema.optional()
              })
              .strict()
              .parse(await body(request))
            json(response, 202, await agentRuntimes.retry(id, input.cursorTrustPath, input))
            return
          }
          if (action === 'fork') {
            const input = agentForkSchema.parse(await body(request))
            json(
              response,
              202,
              await agentRuntimes.fork(
                id,
                input.objective,
                input.model,
                input.reasoningEffort,
                input.attachmentIds,
                input.serviceTier,
                input.mode,
                input.isolateWorkspace
              )
            )
            return
          }
          const input = agentContinueSchema.parse(await body(request))
          sendAcceptedRun(
            response,
            await agentRuntimes.resume(
              id,
              input.objective,
              input.model,
              input.reasoningEffort,
              input.attachmentIds,
              input.accessMode,
              input.queuePlacement,
              input.serviceTier,
              input.mode
            )
          )
          return
        }
        if (
          request.method === 'GET' &&
          url.pathname === '/api/agent-runtimes/conversations/search'
        ) {
          const query = z.string().trim().min(1).max(512).parse(url.searchParams.get('q'))
          json(response, 200, agentRuntimes.searchConversationHistory(query))
          return
        }
        const conversationHistory = url.pathname.match(
          /^\/api\/agent-runtimes\/conversations\/([^/]+)\/history$/
        )
        if (request.method === 'GET' && conversationHistory) {
          const id = z.string().min(1).max(200).parse(decodeURIComponent(conversationHistory[1]))
          const before = z
            .string()
            .min(1)
            .max(200)
            .optional()
            .parse(url.searchParams.get('before') ?? undefined)
          await sendAgentSnapshot(request, response, agentRuntimes.conversationHistory(id, before))
          return
        }
        if (
          request.method === 'POST' &&
          url.pathname === '/api/agent-runtimes/conversations/delete-batch'
        ) {
          const { targets } = agentConversationDeleteBatchSchema.parse(await body(request))
          json(response, 200, await agentTeams!.removeConversations(targets))
          return
        }
        const agentConversation = url.pathname.match(
          /^\/api\/agent-runtimes\/conversations\/([0-9a-f-]{36})\/delete$/
        )
        if (request.method === 'POST' && agentConversation) {
          z.object({})
            .strict()
            .parse(await body(request))
          json(response, 200, await agentTeams!.removeConversation(agentConversation[1]))
          return
        }
        const agentConversationTitle = url.pathname.match(
          /^\/api\/agent-runtimes\/conversations\/([0-9a-f-]{36})\/title$/
        )
        if (request.method === 'POST' && agentConversationTitle) {
          const input = agentConversationTitleSchema.parse(await body(request))
          json(
            response,
            200,
            await agentRuntimes.updateConversationTitle(agentConversationTitle[1], input.title)
          )
          return
        }
        const agentConversationWorkspace = url.pathname.match(
          /^\/api\/agent-runtimes\/conversations\/([0-9a-f-]{36})\/workspace$/
        )
        if (request.method === 'POST' && agentConversationWorkspace) {
          const workspacePath = z.string().trim().min(1).max(1000)
          const input = z
            .union([
              z
                .object({
                  workspacePaths: z.array(workspacePath).min(1).max(maxAgentConversationWorkspaces)
                })
                .strict(),
              z.object({ workspacePath }).strict()
            ])
            .parse(await body(request))
          const workspacePaths =
            'workspacePaths' in input ? input.workspacePaths : [input.workspacePath]
          json(
            response,
            200,
            await agentRuntimes.bindConversationWorkspace(
              agentConversationWorkspace[1],
              workspacePaths
            )
          )
          return
        }
        json(response, 404, { message: 'Agent 执行接口不存在' })
        return
      }
      if (url.pathname.startsWith('/api/design-executor')) {
        if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host || '')) {
          json(response, 403, { message: '仅接受本机看板请求' })
          return
        }
        if (
          request.method === 'POST' &&
          ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
            request.headers.origin || ''
          )
        ) {
          json(response, 403, { message: '自动执行命令必须来自本机看板' })
          return
        }
        if (request.method === 'POST' && request.headers['x-delivery-confirmed'] !== 'yes') {
          json(response, 403, { message: '必须先确认自动执行对 Confluence 和 Jira 的影响' })
          return
        }
        if (request.method === 'GET' && url.pathname === '/api/design-executor') {
          json(response, 200, await designExecutor.dashboard())
          return
        }
        if (request.method === 'POST' && url.pathname === '/api/design-executor/runs') {
          json(response, 202, await designExecutor.start(await body(request)))
          return
        }
        const execution = url.pathname.match(
          /^\/api\/design-executor\/runs\/([0-9a-f-]{36})\/(resume|stop|snapshot|desktop|claim|submit)$/
        )
        if (execution) {
          const [, id, action] = execution
          if (request.method === 'GET' && action === 'desktop') {
            json(response, 200, designExecutor.desktop(id))
            return
          }
          if (request.method === 'POST' && action === 'claim') {
            json(response, 200, await designExecutor.claim(id, await body(request)))
            return
          }
          if (request.method === 'POST' && action === 'submit') {
            json(response, 200, await designExecutor.submit(id, await body(request)))
            return
          }
          if (request.method === 'GET' && action === 'snapshot') {
            json(response, 200, await designExecutor.snapshot(id))
            return
          }
          if (request.method === 'POST' && action === 'resume') {
            json(response, 202, await designExecutor.resume(id, await body(request)))
            return
          }
          if (request.method === 'POST' && action === 'stop') {
            const data = z
              .object({ revision: z.number().int() })
              .strict()
              .parse(await body(request))
            json(response, 202, await designExecutor.stop(id, data.revision))
            return
          }
        }
        json(response, 404, { message: '自动执行接口不存在' })
        return
      }
      if (request.method === 'POST' && url.pathname === '/api/source/refresh') {
        json(response, 200, await service.refreshSource())
        return
      }
      if (url.pathname.startsWith('/api/source/')) {
        await proxySource(request, response, url, sourceBackend)
        return
      }
      if (sourceBackend.handles(url.pathname)) {
        await sourceBackend.dispatch(request, response, `${url.pathname}${url.search}`)
        return
      }
      if (request.method === 'GET' && url.pathname === '/api/health') {
        json(response, 200, {
          ok: true,
          app: 'Delivery Workspace',
          source: 'embedded',
          labEngine: 'Mastra',
          labDemoOnly: true,
          designExecutor: 'Codex desktop session',
          version: await readWorkspaceVersion()
        })
        return
      }
      if (request.method === 'GET' && url.pathname === '/api/dashboard') {
        json(response, 200, await service.dashboard())
        return
      }
      if (request.method === 'GET' && url.pathname === '/api/workflow/events') {
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no'
        })
        trackSse(response)
        const currentRevision = service.revision()
        response.write(
          `id: ${currentRevision}\nevent: ready\ndata: ${JSON.stringify({ revision: currentRevision })}\n\n`
        )
        const lastRevision = Number(request.headers['last-event-id'] || 0)
        if (Number.isFinite(lastRevision) && lastRevision > 0 && lastRevision < currentRevision) {
          response.write(
            `id: ${currentRevision}\nevent: refresh\ndata: ${JSON.stringify({ revision: currentRevision, recovered: true })}\n\n`
          )
        }
        const unsubscribe = service.subscribe((eventRevision) => {
          if (!response.destroyed)
            response.write(
              `id: ${eventRevision}\nevent: refresh\ndata: ${JSON.stringify({ revision: eventRevision })}\n\n`
            )
        })
        const heartbeat = setInterval(() => {
          if (!response.destroyed) response.write(': keepalive\n\n')
        }, 15_000)
        request.on('close', () => {
          clearInterval(heartbeat)
          unsubscribe()
        })
        return
      }
      if (request.method === 'POST' && url.pathname === '/api/runs') {
        const data = startSchema.parse(await body(request))
        json(
          response,
          202,
          await service.start(data.requirementId, data.scenario, undefined, data.context)
        )
        return
      }
      const match = url.pathname.match(
        /^\/api\/runs\/([0-9a-f-]{36})(?:\/(resume|rework|snapshot))?$/
      )
      if (match) {
        const [, runId, action] = match
        if (request.method === 'GET' && !action) {
          json(response, 200, await service.getRun(runId))
          return
        }
        if (request.method === 'GET' && action === 'snapshot') {
          json(response, 200, await service.rawSnapshot(runId))
          return
        }
        if (request.method === 'POST' && action === 'resume') {
          const data = resumeSchema.parse(await body(request))
          json(response, 202, await service.resume(runId, data.action))
          return
        }
        if (request.method === 'POST' && action === 'rework') {
          json(response, 202, await service.rework(runId))
          return
        }
      }
      json(response, 404, { message: '接口不存在' })
      return
    }
    if (sourceBackend.handles(url.pathname)) {
      await sourceBackend.dispatch(request, response, `${url.pathname}${url.search}`)
      return
    }
    if (vite) {
      vite.middlewares(request, response)
      return
    }
    await serveWorkspaceStaticAsset(request, response, {
      distDirectory,
      pathname: url.pathname,
      cacheControl: workspaceStaticCacheControl
    })
  } catch (error) {
    const status =
      error &&
      typeof error === 'object' &&
      'statusCode' in error &&
      [404, 409].includes(Number(error.statusCode))
        ? Number(error.statusCode)
        : 400
    json(response, status, {
      message:
        error instanceof z.ZodError
          ? '输入格式不正确'
          : error instanceof Error
            ? error.message
            : String(error)
    })
  } finally {
    if (mutation) pendingMutations--
  }
})
server.listen(port, '127.0.0.1', () => {
  if (process.env.DELIVERY_SCHEDULER_DISABLED !== '1') sourceBackend.start()
  workspaceReports.start()
  if (process.env.DELIVERY_SCHEDULER_DISABLED !== '1') projectWorkspaces.start()
  setTimeout(scheduleInitialStateBackup, 500).unref()
  console.log(`Delivery Workspace: http://localhost:${port} · unified backend · Mastra lab /lab`)
})
let shutdownTask: Promise<void> | undefined
/** 单个服务关闭失败只记录日志，不得跳过后续关闭、状态备份与租约释放。 */
async function closeStep(label: string, action: () => unknown) {
  try {
    await action()
  } catch (error) {
    console.error(
      `关闭 ${label} 失败，继续关闭其余服务：`,
      error instanceof Error ? error.message : error
    )
  }
}
function shutdown(exitCode = 0) {
  return (shutdownTask ??= (async () => {
    // 极端情况下关闭卡死时，30 秒后强制退出，避免 PM2 等待无限期挂起。
    const forceExit = setTimeout(() => {
      console.error('关闭超时，强制退出')
      process.exit(1)
    }, 30_000)
    forceExit.unref()
    try {
      await closeStep('重启控制', () => workspaceRestart.close())
      await closeStep('SSE 连接', () => closeActiveSseStreams())
      await closeStep('HTTP 服务', () => {
        server.close()
        server.closeIdleConnections?.()
        server.closeAllConnections?.()
      })
      await closeStep('研发订阅', () => {
        unsubscribeJiraDevRuns()
        unsubscribeJiraDevTeams()
      })
      await closeStep('研发自动交付', () => jiraDevAutomation?.close())
      for (const [label, action] of [
        ['项目启动', () => projectLaunch.close()],
        ['项目工作区', () => projectWorkspaces.close()],
        ['远程交付', () => remoteDelivery.close()],
        ['系统目录', () => systemCatalog.close()],
        ['接口中心', () => interfaceCenter.close()],
        ['插件 Jira', () => pluginJira.close()],
        ['插件应用', () => pluginApplications.close()],
        ['插件安装任务', () => pluginDistribution.close()],
        ['自定义插件', () => customPlugins.close()],
        ['工作台报告', () => workspaceReports.close()],
        ['团队群聊', () => groupChat?.close()],
        ['重构管理', () => refactorControl.close(workspaceRestart.isRestarting())],
        ['重构工作区', () => refactorWorkspace.close()],
        ['自动协作', () => agentTeams?.close()],
        ['团队治理', () => teamGovernance.close()],
        ['内嵌后端', () => sourceBackend.close()]
      ] as const)
        await closeStep(label, action)
      await closeStep('账号服务', () =>
        Promise.all(Object.values(accountServices).map((accounts) => accounts.close()))
      )
      await closeStep('定时备份', () => stopStateBackup())
      await Promise.allSettled([
        requirementDevelopment.close(),
        deliveryAcceptance.close(),
        jiraFix.close(),
        jiraFixHandoff.close(),
        jiraDev.close()
      ])
      await Promise.allSettled([
        cliQueue.close(),
        agentRuntimes.close(),
        designExecutor.close(),
        integration.close(),
        integrationRuntime.close(),
        apexBffReview.close(),
        wecomIntegration.close(),
        reportBot.close(),
        deployments.close(),
        yunxiaoDeployments.close()
      ])
      await closeStep('Vite', () => vite?.close())
      await closeStep('用量统计', () => agentUsage.close())
      await closeStep('工作流服务', () => service.close())
    } finally {
      await closeStep('状态备份', () => stateBackup.close())
      await closeStep('状态租约', () => releaseStateLease())
      clearTimeout(forceExit)
      process.exit(exitCode)
    }
  })())
}
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, () => {
    void shutdown()
  })
process.on('unhandledRejection', (reason) => {
  console.error(
    '未处理的异步异常（服务继续运行）：',
    reason instanceof Error ? reason.stack || reason.message : reason
  )
})
