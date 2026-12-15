import type {
  TeamBinding,
  TeamMember,
  TeamRuntimeModelOption,
  TeamRuntimeOption
} from './team-chat-types'

export type BindingHealthIssue = {
  severity: 'error' | 'warning'
  message: string
}

export const TEAM_EFFORT_LABELS: Record<string, string> = {
  '': '默认',
  low: '低 · 极速',
  medium: '中 · 均衡',
  high: '高 · 推荐',
  xhigh: '极高 · 深度',
  max: 'Max',
  ultra: 'Ultra · 极慢'
}

export const TEAM_STAGE_LABELS: Record<string, string> = {
  plan: '制定计划',
  analyst: '需求分析',
  architect: '架构设计',
  implement: '代码实现',
  diagnose: '根因诊断',
  integrate: '联调整合',
  verify: '隔离验证',
  review: '独立审查',
  report: '交付汇总',
  second_opinion: '第二意见'
}

function findRuntime(
  runtimes: readonly TeamRuntimeOption[],
  provider?: string
): TeamRuntimeOption | undefined {
  if (!provider) {
    return undefined
  }
  return runtimes.find((r) => r.provider === provider)
}

function findModelOption(
  runtime: TeamRuntimeOption | undefined,
  binding: Pick<TeamBinding, 'model' | 'catalogAlias'> | null | undefined
): TeamRuntimeModelOption | undefined {
  if (!runtime?.models?.length) {
    return undefined
  }
  const modelId = binding?.model || ''
  return (
    runtime.models.find((m) => m.id === modelId) ??
    (binding?.catalogAlias?.id
      ? runtime.models.find((m) => m.id === binding.catalogAlias?.id)
      : undefined)
  )
}

function pickAvailable(
  runtimes: readonly TeamRuntimeOption[],
  candidates: readonly { provider: string; model: string; effort?: string }[]
): TeamBinding | null {
  for (const cand of candidates) {
    const rt = findRuntime(runtimes, cand.provider)
    if (!rt || rt.ready === false) {
      continue
    }
    const model = rt.models?.find((m) => m.id === cand.model)
    if (!model) {
      continue
    }
    const efforts = model.efforts ?? []
    const effort =
      cand.effort && efforts.includes(cand.effort)
        ? cand.effort
        : efforts.length > 0
          ? efforts.includes('high')
            ? 'high'
            : model.defaultEffort || efforts[0] || ''
          : ''
    return {
      provider: cand.provider,
      model: cand.model,
      reasoningEffort: effort
    }
  }
  const fallbackRt = runtimes.find((r) => r.ready !== false && (r.models?.length ?? 0) > 0)
  if (!fallbackRt) {
    return null
  }
  const model =
    fallbackRt.models?.find((m) => m.id === fallbackRt.defaultModel) ??
    fallbackRt.models?.find((m) => Boolean(m.id)) ??
    fallbackRt.models?.[0]
  if (!model) {
    return null
  }
  const efforts = model.efforts ?? []
  return {
    provider: fallbackRt.provider,
    model: model.id,
    reasoningEffort: efforts.includes('high') ? 'high' : model.defaultEffort || efforts[0] || ''
  }
}

const ROLE_RECOMMENDATIONS: Record<
  string,
  {
    primary: { provider: string; model: string; effort?: string }[]
    fallback: { provider: string; model: string; effort?: string }[]
  }
> = {
  leader: {
    primary: [
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' },
      { provider: 'codex', model: 'gpt-6.2-astra', effort: 'high' },
      { provider: 'antigravity', model: 'claude-opus-5-5-high' },
      { provider: 'antigravity', model: 'gemini-4-neon-high' }
    ],
    fallback: [
      { provider: 'antigravity', model: 'claude-opus-5-5-high' },
      { provider: 'cursor', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'high' }
    ]
  },
  analyst: {
    primary: [
      { provider: 'antigravity', model: 'gemini-4-neon-high' },
      { provider: 'antigravity', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' }
    ],
    fallback: [
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' },
      { provider: 'cursor', model: 'claude-opus-5-5-high' },
      { provider: 'antigravity', model: 'claude-opus-5-5-high' }
    ]
  },
  architect: {
    primary: [
      { provider: 'antigravity', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh' },
      { provider: 'cursor', model: 'claude-opus-5-5-high' }
    ],
    fallback: [
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh' },
      { provider: 'antigravity', model: 'gemini-4-neon-xhigh' },
      { provider: 'cursor', model: 'claude-opus-5-5-xhigh' }
    ]
  },
  engineer: {
    primary: [
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' },
      { provider: 'antigravity', model: 'gemini-4-neon-high' }
    ],
    fallback: [
      { provider: 'antigravity', model: 'gemini-4-neon-high' },
      { provider: 'cursor', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'high' }
    ]
  },
  frontend: {
    primary: [
      { provider: 'antigravity', model: 'gemini-4-neon-high' },
      { provider: 'antigravity', model: 'gemini-4-neon-xhigh' },
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'high' }
    ],
    fallback: [
      { provider: 'cursor', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'high' },
      { provider: 'antigravity', model: 'claude-opus-5-5-high' }
    ]
  },
  verifier: {
    primary: [
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'medium' },
      { provider: 'antigravity', model: 'gemini-4-carbon-high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'medium' }
    ],
    fallback: [
      { provider: 'antigravity', model: 'gemini-4-carbon-high' },
      { provider: 'antigravity', model: 'gemini-4-neon-medium' },
      { provider: 'cursor', model: 'composer-2.5' }
    ]
  },
  reviewer: {
    primary: [
      { provider: 'antigravity', model: 'claude-opus-5-5-high' },
      { provider: 'cursor', model: 'claude-opus-5-5-high' },
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh' }
    ],
    fallback: [
      { provider: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh' },
      { provider: 'cursor', model: 'claude-opus-5-5-xhigh' },
      { provider: 'antigravity', model: 'gemini-4-neon-xhigh' }
    ]
  },
  reporter: {
    primary: [
      { provider: 'antigravity', model: 'gemini-4-carbon-medium' },
      { provider: 'antigravity', model: 'gemini-4-neon-medium' },
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'low' }
    ],
    fallback: [
      { provider: 'codex', model: 'gpt-6.2-sol', effort: 'low' },
      { provider: 'cursor', model: 'composer-2.5-fast' },
      { provider: 'antigravity', model: 'gemini-4-carbon-low' }
    ]
  }
}

export function buildRecommendedMemberBindings(
  members: readonly TeamMember[],
  runtimes: readonly TeamRuntimeOption[]
): TeamMember[] {
  return members.map((member) => {
    const spec = ROLE_RECOMMENDATIONS[member.id] ?? ROLE_RECOMMENDATIONS.engineer
    const primary = pickAvailable(runtimes, spec.primary)
    const fallbackCandidates = spec.fallback.filter(
      (c) => !primary || c.provider !== primary.provider || c.model !== primary.model
    )
    const fallback = pickAvailable(runtimes, fallbackCandidates)
    return {
      ...member,
      ...(primary ? { binding: primary } : {}),
      fallbackBinding:
        fallback &&
        (!primary || fallback.provider !== primary.provider || fallback.model !== primary.model)
          ? fallback
          : null
    }
  })
}

export function inspectBindingHealth(
  binding: TeamBinding | null | undefined,
  runtimes: readonly TeamRuntimeOption[],
  isPrimary = true
): BindingHealthIssue | null {
  if (!binding?.provider) {
    return isPrimary ? { severity: 'error', message: '尚未绑定执行器与模型' } : null
  }
  if (runtimes.length === 0) {
    return null
  }
  const rt = findRuntime(runtimes, binding.provider)
  if (!rt) {
    return { severity: 'error', message: `未知执行器 ${binding.provider}` }
  }
  if (rt.ready === false) {
    return { severity: 'error', message: `${rt.label} 当前未就绪，请更换或检查登录` }
  }
  if (rt.models?.length) {
    const modelOpt = findModelOption(rt, binding)
    if (!modelOpt) {
      return {
        severity: 'error',
        message: `模型 ${binding.model || '默认'} 不在 ${rt.label} 可用目录中（可能已下线）`
      }
    }
    const efforts = modelOpt.efforts ?? []
    if (
      efforts.length > 0 &&
      binding.reasoningEffort &&
      !efforts.includes(binding.reasoningEffort)
    ) {
      return {
        severity: 'error',
        message: `${modelOpt.label || modelOpt.id} 不支持推理强度 ${binding.reasoningEffort}`
      }
    }
    if (binding.provider === 'codex' && efforts.length > 0 && !binding.reasoningEffort) {
      return { severity: 'warning', message: 'Codex 岗位建议明确设置推理强度（推荐 high/medium）' }
    }
  }
  if (binding.reasoningEffort === 'ultra') {
    return {
      severity: 'warning',
      message: 'Ultra 推理耗时较长且消耗高，日常协作建议改为 high 或 medium'
    }
  }
  return null
}

export function resolveDefaultEffortForModel(
  runtime: TeamRuntimeOption | undefined,
  modelId: string,
  preferred = 'high'
): string {
  const modelOpt = runtime?.models?.find((m) => m.id === modelId)
  const efforts = modelOpt?.efforts ?? []
  if (efforts.length === 0) {
    return ''
  }
  if (efforts.includes(preferred)) {
    return preferred
  }
  if (modelOpt?.defaultEffort && efforts.includes(modelOpt.defaultEffort)) {
    return modelOpt.defaultEffort
  }
  return efforts[0] ?? ''
}
