export type DeploymentStatus =
  | 'dispatching'
  | 'queued'
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'unknown'

export type JenkinsConnection = {
  baseUrl: string
  username: string
  hasToken: boolean
}

export type DeploymentProject = {
  id: string
  name: string
  repository: string
  paths: string[]
  branches: string[]
}

export type DeploymentBinding = {
  id: string
  projectId: string
  environment: string
  jobFullName: string
}

export type JenkinsParameter = {
  name: string
  description: string
  type: 'string' | 'boolean' | 'choice' | 'password' | 'unsupported'
  defaultValue?: string | boolean
  choices?: string[]
}

export type JenkinsJob = {
  fullName: string
  name: string
  url: string
  buildable: boolean
  parameters: JenkinsParameter[]
}

export type DeploymentRunStep = {
  name: string
  status: string
  jobId?: string
}

export type DeploymentRun = {
  id: string
  requestId: string
  bindingId: string
  projectId: string
  projectName: string
  environment: string
  jobFullName: string
  status: DeploymentStatus
  createdAt: string
  updatedAt: string
  queueId?: number
  buildNumber?: number
  buildUrl?: string
  result?: string
  error?: string
  provider?: 'yunxiao'
  organizationId?: string
  pipelineId?: string
  pipelineRunId?: string
  steps?: DeploymentRunStep[]
}

export type DeploymentDashboard = {
  config: JenkinsConnection
  projects: DeploymentProject[]
  bindings: DeploymentBinding[]
  runs: DeploymentRun[]
  yunxiao?: { hasToken: boolean }
}

export type NativeCloudEnvironment = {
  environment: string
  name: string
  url: string
}

export type NativeDeploymentProject = {
  id: string
  name: string
  repository: string
  projectUrl: string
  environments: NativeCloudEnvironment[]
}

export type YunxiaoPipeline = {
  name: string
  sources: { repo: string; branch: string }[]
}

export type DeploymentLog = {
  text: string
  nextOffset: number
  moreData: boolean
}

export type DeployLogLevel = 'error' | 'warn' | 'success' | 'info'

export type StructuredLogLine = {
  lineNumber: number
  text: string
  level: DeployLogLevel
}

export type ParsedDeploymentLog = {
  totalLines: number
  errorCount: number
  warnCount: number
  lines: StructuredLogLine[]
}

export const DEPLOYMENT_STATUS_LABELS: Record<DeploymentStatus, string> = {
  dispatching: '提交中',
  queued: '排队中',
  running: '发布中',
  success: '已成功',
  failed: '失败',
  cancelled: '已取消',
  unknown: '待确认'
}

export function isRunActive(run?: DeploymentRun): boolean {
  return Boolean(run && ['dispatching', 'queued', 'running'].includes(run.status))
}

export function isRunPollable(run?: DeploymentRun): boolean {
  return (
    isRunActive(run) ||
    Boolean(run && run.provider === 'yunxiao' && run.pipelineRunId && run.status === 'unknown')
  )
}

export function statusTone(
  status: DeploymentStatus
): 'success' | 'danger' | 'active' | 'warning' | 'neutral' {
  if (status === 'success') {
    return 'success'
  }
  if (status === 'failed') {
    return 'danger'
  }
  if (status === 'running' || status === 'queued' || status === 'dispatching') {
    return 'active'
  }
  if (status === 'unknown') {
    return 'warning'
  }
  return 'neutral'
}

export type EnvTier = 'prod' | 'stage' | 'test' | 'dev' | 'other'

export function classifyEnvironmentTier(env: string): EnvTier {
  const lower = env.trim().toLowerCase()
  if (/(^|[-_.\s])(prod|production|online|prd|生产)($|[-_.\s])/.test(lower)) {
    return 'prod'
  }
  if (/(^|[-_.\s])(pre|stage|staging|uat|gray|canary|预发|灰度)($|[-_.\s])/.test(lower)) {
    return 'stage'
  }
  if (/(^|[-_.\s])(test|qa|sit|aftersale|测试)($|[-_.\s])/.test(lower)) {
    return 'test'
  }
  if (/(^|[-_.\s])(dev|develop|local|开发)($|[-_.\s])/.test(lower)) {
    return 'dev'
  }
  return 'other'
}

export function environmentTierLabel(tier: EnvTier): string {
  switch (tier) {
    case 'prod':
      return 'PROD'
    case 'stage':
      return 'PRE'
    case 'test':
      return 'TEST'
    case 'dev':
      return 'DEV'
    default:
      return 'ENV'
  }
}

export function mergeDeploymentProjects(
  projects: DeploymentProject[],
  nativeProjects: NativeDeploymentProject[]
): DeploymentProject[] {
  const merged = new Map(projects.map((project) => [project.id, project]))
  for (const project of nativeProjects) {
    if (!merged.has(project.id)) {
      merged.set(project.id, {
        id: project.id,
        name: project.name,
        repository: project.repository,
        paths: [],
        branches: []
      })
    }
  }
  return [...merged.values()]
}

export function buildJenkinsJobUrl(baseUrl: string | undefined, jobFullName: string): string {
  if (!baseUrl) {
    return ''
  }
  const cleanBase = baseUrl.replace(/\/+$/, '')
  const segments = jobFullName
    .split('/')
    .map((part) => `job/${encodeURIComponent(part)}`)
    .join('/')
  return `${cleanBase}/${segments}/`
}

export function formatDeployTime(iso?: string): string {
  if (!iso) {
    return ''
  }
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) {
    return iso
  }
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const ANSI_ESCAPE_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[a-zA-Z]`, 'g')
const LOG_ERROR_RE =
  /(\bERROR\b|\bFATAL\b|\bFAIL(?:ED|URE)?\b|\bException\b|ERR!|exit code [1-9]|构建失败|部署失败)/i
const LOG_WARN_RE = /(\bWARN(?:ING)?\b|\bDEPRECATED\b|告警|注意)/i
const LOG_SUCCESS_RE =
  /(\bFinished:\s*SUCCESS\b|\bBUILD SUCCESS\b|\bSUCCESSFULLY\b|部署成功|构建成功)/i

export function stripAnsiCodes(input: string): string {
  return (input || '').replace(ANSI_ESCAPE_RE, '')
}

export function parseStructuredLogLines(
  raw: string,
  options: { keyword?: string; levelFilter?: 'all' | 'issues' } = {}
): ParsedDeploymentLog {
  const cleaned = stripAnsiCodes(raw || '').replace(/\r\n/g, '\n')
  if (!cleaned.trim()) {
    return { totalLines: 0, errorCount: 0, warnCount: 0, lines: [] }
  }
  const rawLines = cleaned.split('\n')
  if (rawLines.length > 1 && rawLines.at(-1) === '') {
    rawLines.pop()
  }
  const needle = (options.keyword || '').trim().toLowerCase()
  const issuesOnly = options.levelFilter === 'issues'

  let errorCount = 0
  let warnCount = 0
  const lines: StructuredLogLine[] = []

  for (let i = 0; i < rawLines.length; i += 1) {
    const text = rawLines[i] ?? ''
    const level: DeployLogLevel = LOG_ERROR_RE.test(text)
      ? 'error'
      : LOG_WARN_RE.test(text)
        ? 'warn'
        : LOG_SUCCESS_RE.test(text)
          ? 'success'
          : 'info'
    if (level === 'error') {
      errorCount += 1
    } else if (level === 'warn') {
      warnCount += 1
    }
    if (issuesOnly && level !== 'error' && level !== 'warn') {
      continue
    }
    if (needle && !text.toLowerCase().includes(needle)) {
      continue
    }
    lines.push({ lineNumber: i + 1, text, level })
  }

  return { totalLines: rawLines.length, errorCount, warnCount, lines }
}

export function isValidManualDeploymentUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim())
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}
