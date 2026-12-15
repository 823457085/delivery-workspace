import { describe, expect, it } from 'vitest'
import { buildCollaborationChatStream, extractTurnMarkdown } from './team-chat-stream'
import type { TeamCollaborationEnvelope } from './team-chat-types'

describe('team-chat-stream', () => {
  it('returns empty stream when round has no automatic taskId', () => {
    const envelopes: TeamCollaborationEnvelope[] = [
      {
        task: {
          id: 'task-1',
          state: 'running',
          chat: {
            messages: [
              { id: 'u1', role: 'user', text: 'initial', createdAt: '2026-01-01T00:00:00Z' },
              {
                id: 'a1',
                role: 'assistant',
                kind: 'message',
                text: 'hello',
                createdAt: '2026-01-01T00:00:01Z'
              }
            ]
          }
        }
      }
    ]
    expect(buildCollaborationChatStream(envelopes, [], undefined)).toEqual([])
    expect(buildCollaborationChatStream(envelopes, [], 'task-1')).toHaveLength(1)
  })

  it('marks only replyable plan questions and waiting_input asks as pending', () => {
    const envelopes: TeamCollaborationEnvelope[] = [
      {
        task: {
          id: 'task-1',
          state: 'waiting_input',
          plan: {
            questions: [{ id: 'q1', text: '需要改 API 吗？', blocking: true }]
          },
          nodes: [
            { id: 'plan-node', stage: 'plan', status: 'completed', attempt: 1 },
            { id: 'eng-node', stage: 'implement', status: 'waiting_input', attempt: 2 }
          ],
          chat: {
            messages: [
              { id: 'u0', role: 'user', text: 'start', createdAt: '2026-01-01T00:00:00Z' },
              {
                id: 'workspace:1',
                role: 'assistant',
                kind: 'question',
                hostGenerated: true,
                text: '请选择工作区',
                createdAt: '2026-01-01T00:00:01Z'
              },
              {
                id: 'plan-question:plan-node:q1',
                role: 'assistant',
                kind: 'question',
                text: '需要改 API 吗？',
                createdAt: '2026-01-01T00:00:02Z'
              },
              {
                id: 'ask-uuid-1',
                role: 'assistant',
                kind: 'question',
                text: '请确认端口',
                createdAt: '2026-01-01T00:00:03Z'
              }
            ]
          }
        },
        messages: [
          {
            id: 'ask-uuid-1',
            type: 'ask',
            to: { kind: 'user' },
            processing: 'pending',
            nodeId: 'eng-node:2'
          }
        ]
      }
    ]

    const items = buildCollaborationChatStream(envelopes, [], 'task-1')
    const byId = new Map(items.map((item) => [item.id, item.questionState]))
    expect(byId.get('workspace:1')).toBeUndefined()
    expect(byId.get('plan-question:plan-node:q1')).toBe('pending')
    expect(byId.get('ask-uuid-1')).toBe('pending')
  })

  it('preserves prose surrounding non-delivery-report json snippets', () => {
    const proseWithJson = [
      '这里是排查说明，下面是示例响应：',
      '```json',
      '{"summary": "example payload"}',
      '```',
      '请按上述字段核对。'
    ].join('\n')

    const parsedProse = extractTurnMarkdown(proseWithJson)
    expect(parsedProse.hasRawReport).toBe(false)
    expect(parsedProse.markdown).toBe(proseWithJson)

    const deliveryReport = [
      '```delivery-report',
      '{"conversationReply": {"text": "已完成修复"}, "summary": "已完成修复"}',
      '```'
    ].join('\n')
    const parsedReport = extractTurnMarkdown(deliveryReport)
    expect(parsedReport.hasRawReport).toBe(true)
    expect(parsedReport.markdown).toBe('已完成修复')
  })
})
