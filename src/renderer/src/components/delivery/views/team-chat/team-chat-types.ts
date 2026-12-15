export type TeamAccessMode = 'full' | 'workspace'

export type TeamBinding = {
  provider: string
  model: string
  reasoningEffort?: string
  catalogAlias?: { id: string; label: string }
}

export type TeamMember = {
  id: string
  name: string
  instructions?: string
  allowedActions?: string
  capability?: string
  enabled: boolean
  binding?: TeamBinding
  fallbackBinding?: TeamBinding | null
}

export type TeamConfig = {
  revision: number
  name: string
  members: TeamMember[]
}

export type TeamRoomSummary = {
  id: string
  title: string
  workspacePath?: string
  workspacePaths?: string[]
  paused?: boolean
  state?: string
  activeMember?: string
  waitingForLogin?: boolean
  createdAt?: string
  updatedAt?: string
}

export type TeamTurnFallback = {
  from?: TeamBinding
  to?: TeamBinding
  reason?: string
  runId?: string
}

export type TeamTurn = {
  id: string
  member: TeamMember
  attempt?: number
  runId?: string
  status?: string
  state?: string
  provider?: string
  model?: string
  result?: string
  summary?: string
  output?: string
  error?: string
  updatedAt?: string
  executionBinding?: TeamBinding
  fallbacks?: TeamTurnFallback[]
}

export type TeamRound = {
  id: string
  requestId?: string
  text: string
  state?: string
  createdAt?: string
  updatedAt?: string
  automatic?: {
    taskId?: string
    error?: string
  }
  turns?: TeamTurn[]
}

export type TeamRunEvent = {
  id?: string
  type?: string
  message?: string
  toolName?: string
  command?: string
  createdAt?: string
}

export type TeamRun = {
  id: string
  provider?: string
  model?: string
  reasoningEffort?: string
  status?: string
  result?: string
  summary?: string
  output?: string
  error?: string
  createdAt?: string
  updatedAt?: string
  events?: TeamRunEvent[]
  changedFiles?: (string | { path?: string; status?: string })[]
}

export type TeamChatMessage = {
  id: string
  role: 'user' | 'assistant' | string
  kind?: string
  profileId?: string
  nodeId?: string
  text: string
  replyTo?: string
  hostGenerated?: boolean
  createdAt?: string
}

export type TeamTaskPlan = {
  templateId?: string
  reason?: string
  risk?: string
  acceptanceCriteria?: { id?: string; text?: string; stage?: string; source?: string }[]
  allowedPaths?: string[]
  risks?: string[]
  needsAnalyst?: boolean
  needsArchitect?: boolean
  questions?: { id?: string; text?: string; blocking?: boolean }[]
  ownership?: { owner?: string; paths?: string[] }[]
}

export type TeamTaskNode = {
  id: string
  profileId?: string
  stage?: string
  purpose?: string
  status?: string
  round?: number
  attempt?: number
  runId?: string
  result?: string
  error?: string
  reason?: string
}

export type TeamCollaborationTask = {
  id: string
  objective?: string
  state: string
  round?: number
  planRevision?: number
  reason?: string
  plan?: TeamTaskPlan | null
  nodes?: TeamTaskNode[]
  chat?: {
    messages?: TeamChatMessage[]
    pendingInputs?: { id: string; text?: string }[]
    coordination?: { text?: string; phase?: string }
  }
}

export type TeamPlanDecisionAction = 'confirm' | 'replan' | 'cancel'

export type TeamTaskDecisionAction =
  | 'retry'
  | 'retry_review_codex'
  | 'escalate'
  | 'cancel'
  | 'ask_leader'

export type TeamCollaborationEnvelope = {
  task: TeamCollaborationTask
  messages?: {
    id: string
    correlationId?: string
    type?: string
    to?: { kind?: string }
    processing?: string
    nodeId?: string
  }[]
}

export type TeamRoomDetail = {
  room: {
    id: string
    title: string
    workspacePath?: string
    workspacePaths?: string[]
    paused?: boolean
    rounds?: TeamRound[]
    createdAt?: string
    updatedAt?: string
    source?: {
      workflow?: string
      issueKey?: string
      issueUrl?: string
    }
  }
  runs?: TeamRun[]
  collaboration?: TeamCollaborationEnvelope | null
  collaborations?: TeamCollaborationEnvelope[]
}

export type TeamRuntimeModelOption = {
  id: string
  label?: string
  efforts?: string[]
  defaultEffort?: string
}

export type TeamRuntimeOption = {
  provider: string
  label: string
  ready?: boolean
  defaultModel?: string
  models?: TeamRuntimeModelOption[]
}

export type LocalProjectOption = {
  path: string
  displayName?: string
  projectName?: string
}

export type QuestionReplyTarget = {
  taskId: string
  questionId: string
  text: string
  memberName: string
}
