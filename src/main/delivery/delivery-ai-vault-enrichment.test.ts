import { describe, expect, it } from 'vitest'
import type {
  AiVaultListResult,
  AiVaultSession
} from '../../shared/ai-vault/contracts/ai-vault-types'
import { stripDeliveryBoilerplateFromListResult } from './delivery-ai-vault-enrichment'

function makeSession(overrides: Partial<AiVaultSession>): AiVaultSession {
  return {
    id: 'local:antigravity:sess-1:/tmp/transcript.jsonl',
    executionHostId: 'local',
    agent: 'antigravity',
    sessionId: 'sess-1',
    title: '默认标题',
    cwd: null,
    branch: null,
    model: null,
    filePath: '/tmp/transcript.jsonl',
    codexHome: null,
    createdAt: '2026-12-14T11:00:00.000Z',
    updatedAt: '2026-12-14T11:05:00.000Z',
    modifiedAt: '2026-12-14T11:05:00.000Z',
    messageCount: 4,
    totalTokens: 0,
    previewMessages: [],
    queuedMessageCount: 0,
    subagentTranscriptCount: 0,
    resumeCommand: '',
    subagent: null,
    ...overrides
  }
}

describe('stripDeliveryBoilerplateFromListResult', () => {
  it('strips injected Delivery Workspace context from adopted structured session titles', () => {
    const result: AiVaultListResult = {
      sessions: [
        makeSession({
          title:
            '为什么打开的是 cli？ 而不是可视化页面？ 工作台执行上下文：你由 Delivery Workspace 以 Agent 模式调用。用户已为当前会话任务选择完全访问',
          structuredSession: {
            sessionId: 'f0b9a444-2ea1-4964-b809-7df61fb8f2e9',
            workspaceId: 'b576b5f3::/Users/lzr/Desktop/工作台/Delivery-share-2026-09-24'
          }
        })
      ],
      issues: [],
      scannedAt: '2026-12-14T11:10:00.000Z'
    }

    const cleaned = stripDeliveryBoilerplateFromListResult(result)
    expect(cleaned.sessions[0]?.title).toBe('为什么打开的是 cli？ 而不是可视化页面？')
  })
})
