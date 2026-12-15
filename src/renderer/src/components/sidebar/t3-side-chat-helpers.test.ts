import { describe, expect, it } from 'vitest'
import {
  extractCleanSideChatReply,
  isSideChatRunSettled,
  resolveSideChatRunStart
} from './t3-side-chat-helpers'

describe('t3-side-chat-helpers', () => {
  it('accepts both flat AgentRun responses and wrapped { run } responses', () => {
    expect(
      resolveSideChatRunStart({
        id: 'run-123',
        conversationId: 'conv-456',
        status: 'queued'
      })
    ).toEqual({ id: 'run-123', conversationId: 'conv-456' })

    expect(
      resolveSideChatRunStart({
        run: { id: 'run-789', conversationId: 'conv-999' }
      })
    ).toEqual({ id: 'run-789', conversationId: 'conv-999' })

    expect(resolveSideChatRunStart(null)).toBeNull()
    expect(resolveSideChatRunStart({})).toBeNull()
  })

  it('recognizes terminal statuses including interrupted and waits for flushing completed results', () => {
    expect(isSideChatRunSettled({ id: '1', status: 'queued' })).toBe(false)
    expect(isSideChatRunSettled({ id: '1', status: 'running' })).toBe(false)
    expect(
      isSideChatRunSettled({ id: '1', status: 'completed', resultReady: false, result: '' })
    ).toBe(false)
    expect(
      isSideChatRunSettled({ id: '1', status: 'completed', resultReady: true, result: 'Done' })
    ).toBe(true)
    expect(isSideChatRunSettled({ id: '1', status: 'interrupted' })).toBe(true)
    expect(isSideChatRunSettled({ id: '1', status: 'failed' })).toBe(true)
  })

  it('extracts delivery-report conversationReply or summary cleanly', () => {
    expect(
      extractCleanSideChatReply(
        '```delivery-report\n{"conversationReply":{"text":"回答内容"}}\n```'
      )
    ).toBe('回答内容')
    expect(extractCleanSideChatReply('普通回复')).toBe('普通回复')
  })
})
