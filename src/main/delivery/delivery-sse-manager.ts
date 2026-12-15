import type { WebContents } from 'electron'
import type {
  DeliverySseEvent,
  DeliverySseStreamName
} from '../../shared/delivery/delivery-ipc-types'

const SSE_STREAM_PATHS: Record<DeliverySseStreamName, string> = {
  workspace: '/api/workspace/events?agentRuns=summaries',
  'agent-runtimes': '/api/agent-runtimes/events?updates=summaries',
  workflow: '/api/workflow/events'
}

type StreamSubscriberEntry = {
  count: number
  onDestroyed: () => void
}

export class DeliverySseManager {
  private readonly subscribers = new Map<
    DeliverySseStreamName,
    Map<WebContents, StreamSubscriberEntry>
  >()
  private readonly streamControllers = new Map<DeliverySseStreamName, AbortController>()

  constructor(private readonly resolveBaseUrl: () => Promise<string | null>) {}

  subscribe(stream: DeliverySseStreamName, sender: WebContents): void {
    if (sender.isDestroyed()) {
      return
    }
    let bucket = this.subscribers.get(stream)
    if (!bucket) {
      bucket = new Map()
      this.subscribers.set(stream, bucket)
    }
    const existing = bucket.get(sender)
    if (existing) {
      existing.count += 1
    } else {
      const onDestroyed = (): void => {
        this.removeSubscriber(stream, sender, true)
      }
      bucket.set(sender, { count: 1, onDestroyed })
      sender.once('destroyed', onDestroyed)
    }
    if (!this.streamControllers.has(stream)) {
      void this.runStreamLoop(stream)
    }
  }

  unsubscribe(stream: DeliverySseStreamName, sender: WebContents): void {
    this.removeSubscriber(stream, sender, false)
  }

  private removeSubscriber(
    stream: DeliverySseStreamName,
    sender: WebContents,
    forceAll: boolean
  ): void {
    const bucket = this.subscribers.get(stream)
    const entry = bucket?.get(sender)
    if (!bucket || !entry) {
      return
    }
    if (!forceAll && entry.count > 1) {
      entry.count -= 1
      return
    }
    bucket.delete(sender)
    if (!sender.isDestroyed()) {
      sender.off('destroyed', entry.onDestroyed)
    }
    if (bucket.size === 0) {
      this.subscribers.delete(stream)
      const controller = this.streamControllers.get(stream)
      if (controller) {
        controller.abort()
        this.streamControllers.delete(stream)
      }
    }
  }

  restartAll(): void {
    // Snapshot entries first: runStreamLoop inserts back into streamControllers synchronously.
    const activeControllers = Array.from(this.streamControllers.entries())
    for (const [stream, controller] of activeControllers) {
      controller.abort()
      this.streamControllers.delete(stream)
    }
    const activeSubscribers = Array.from(this.subscribers.entries())
    for (const [stream, bucket] of activeSubscribers) {
      if (bucket.size > 0 && !this.streamControllers.has(stream)) {
        void this.runStreamLoop(stream)
      }
    }
  }

  dispose(): void {
    for (const controller of this.streamControllers.values()) {
      controller.abort()
    }
    this.streamControllers.clear()
    for (const bucket of this.subscribers.values()) {
      for (const [sender, entry] of bucket.entries()) {
        if (!sender.isDestroyed()) {
          sender.off('destroyed', entry.onDestroyed)
        }
      }
    }
    this.subscribers.clear()
  }

  private emit(stream: DeliverySseStreamName, eventName: string, rawData: string): void {
    const bucket = this.subscribers.get(stream)
    if (!bucket || bucket.size === 0) {
      return
    }
    let parsed: unknown = rawData
    try {
      parsed = JSON.parse(rawData)
    } catch {
      parsed = rawData
    }
    const payload: DeliverySseEvent = {
      stream,
      event: eventName || 'message',
      data: parsed,
      receivedAt: new Date().toISOString()
    }
    for (const target of bucket.keys()) {
      if (!target.isDestroyed()) {
        target.send('delivery:sse:event', payload)
      }
    }
  }

  private async runStreamLoop(stream: DeliverySseStreamName): Promise<void> {
    const controller = new AbortController()
    this.streamControllers.set(stream, controller)

    while (!controller.signal.aborted && (this.subscribers.get(stream)?.size ?? 0) > 0) {
      const baseUrl = await this.resolveBaseUrl()
      if (!baseUrl) {
        await new Promise((resolve) => setTimeout(resolve, 4000))
        continue
      }
      try {
        const parsed = new URL(baseUrl)
        const response = await fetch(`${baseUrl}${SSE_STREAM_PATHS[stream]}`, {
          method: 'GET',
          headers: {
            Host: parsed.host,
            Accept: 'text/event-stream',
            'Cache-Control': 'no-cache'
          },
          signal: controller.signal
        })
        if (!response.ok || !response.body) {
          await new Promise((resolve) => setTimeout(resolve, 3000))
          continue
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let currentEvent = 'message'
        let dataLines: string[] = []

        while (!controller.signal.aborted) {
          const { done, value } = await reader.read()
          if (done) {
            break
          }
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split(/\r?\n/)
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            if (line === '') {
              if (dataLines.length > 0) {
                this.emit(stream, currentEvent, dataLines.join('\n'))
                dataLines = []
              }
              currentEvent = 'message'
              continue
            }
            if (line.startsWith(':')) {
              continue
            }
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart())
            }
          }
        }
      } catch {
        if (controller.signal.aborted) {
          break
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }

    if (this.streamControllers.get(stream) === controller) {
      this.streamControllers.delete(stream)
    }
  }
}
