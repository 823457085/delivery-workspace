import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
import { DeliverySseManager } from './delivery-sse-manager'

function createFakeSender(): {
  sender: WebContents
  emitter: EventEmitter
  destroy: () => void
  sent: unknown[][]
} {
  const emitter = new EventEmitter()
  let destroyed = false
  const sent: unknown[][] = []
  const sender = {
    isDestroyed: () => destroyed,
    send: (...args: unknown[]) => {
      sent.push(args)
    },
    once: (event: string, listener: (...args: unknown[]) => void) => {
      emitter.once(event, listener)
      return sender
    },
    off: (event: string, listener: (...args: unknown[]) => void) => {
      emitter.off(event, listener)
      return sender
    }
  } as unknown as WebContents
  return {
    sender,
    emitter,
    sent,
    destroy: () => {
      destroyed = true
      emitter.emit('destroyed')
    }
  }
}

describe('DeliverySseManager', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('restarts streams synchronously without infinite recursion', async () => {
    let fetchCalls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      fetchCalls += 1
      return new Promise((_resolve, reject) => {
        const signal = init?.signal
        if (signal?.aborted) {
          reject(new Error('aborted'))
          return
        }
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
    })

    const manager = new DeliverySseManager(async () => 'http://127.0.0.1:5299')
    const { sender } = createFakeSender()
    manager.subscribe('workspace', sender)
    await Promise.resolve()
    await Promise.resolve()
    expect(fetchCalls).toBe(1)

    // Previously looped infinitely because runStreamLoop re-inserted into the iterated Map.
    manager.restartAll()
    await Promise.resolve()
    await Promise.resolve()
    expect(fetchCalls).toBe(2)

    manager.dispose()
  })

  it('refcounts duplicate subscriptions per WebContents and cleans up destroyed listeners', async () => {
    const signals: AbortSignal[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      if (init?.signal) {
        signals.push(init.signal)
      }
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
    })

    const manager = new DeliverySseManager(async () => 'http://127.0.0.1:5299')
    const { sender, emitter } = createFakeSender()

    manager.subscribe('workspace', sender)
    manager.subscribe('workspace', sender)
    await Promise.resolve()
    await Promise.resolve()

    expect(emitter.listenerCount('destroyed')).toBe(1)
    expect(signals).toHaveLength(1)
    expect(signals[0]?.aborted).toBe(false)

    // First unsubscribe decrements refcount without tearing down the stream.
    manager.unsubscribe('workspace', sender)
    expect(signals[0]?.aborted).toBe(false)
    expect(emitter.listenerCount('destroyed')).toBe(1)

    // Second unsubscribe drops the last ref and aborts the upstream stream + listener.
    manager.unsubscribe('workspace', sender)
    expect(signals[0]?.aborted).toBe(true)
    expect(emitter.listenerCount('destroyed')).toBe(0)
  })

  it('forces stream teardown when the only subscribed WebContents is destroyed', async () => {
    const signals: AbortSignal[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      if (init?.signal) {
        signals.push(init.signal)
      }
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      })
    })

    const manager = new DeliverySseManager(async () => 'http://127.0.0.1:5299')
    const fake = createFakeSender()

    manager.subscribe('workspace', fake.sender)
    manager.subscribe('workspace', fake.sender)
    await Promise.resolve()
    await Promise.resolve()
    expect(signals[0]?.aborted).toBe(false)

    fake.destroy()
    expect(signals[0]?.aborted).toBe(true)
  })
})
