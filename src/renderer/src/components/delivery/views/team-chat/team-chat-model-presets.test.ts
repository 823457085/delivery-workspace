import { describe, expect, it } from 'vitest'
import { buildRecommendedMemberBindings, inspectBindingHealth } from './team-chat-model-presets'
import type { TeamMember, TeamRuntimeOption } from './team-chat-types'

describe('team-chat-model-presets', () => {
  it('recognizes catalogAlias bindings as healthy when alias exists in runtime models', () => {
    const runtimes: TeamRuntimeOption[] = [
      {
        provider: 'claude',
        label: 'Claude Code',
        ready: true,
        models: [{ id: 'sonnet', label: 'Claude Sonnet' }]
      }
    ]

    const issue = inspectBindingHealth(
      {
        provider: 'claude',
        model: 'claude-sonnet-4-6',
        catalogAlias: { id: 'sonnet', label: 'Claude Sonnet' }
      },
      runtimes,
      true
    )

    expect(issue).toBeNull()
  })

  it('clears stale broken fallback bindings when no distinct healthy fallback exists', () => {
    const runtimes: TeamRuntimeOption[] = [
      {
        provider: 'codex',
        label: 'Codex',
        ready: true,
        defaultModel: 'gpt-6.3-astra',
        models: [{ id: 'gpt-6.3-astra', label: 'GPT 6.3 Astra', efforts: ['medium', 'high'] }]
      }
    ]
    const members: TeamMember[] = [
      {
        id: 'leader',
        name: '研发负责人',
        enabled: true,
        binding: { provider: 'codex', model: 'deprecated-model', reasoningEffort: 'high' },
        fallbackBinding: { provider: 'cursor', model: 'offline-model' }
      }
    ]

    const [recommended] = buildRecommendedMemberBindings(members, runtimes)
    expect(recommended?.binding).toEqual({
      provider: 'codex',
      model: 'gpt-6.3-astra',
      reasoningEffort: 'high'
    })
    expect(recommended?.fallbackBinding).toBeNull()
  })
})
