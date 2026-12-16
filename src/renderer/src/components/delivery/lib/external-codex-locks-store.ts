import { useEffect, useSyncExternalStore } from 'react'
import type { DeliveryExternalCodexLock } from '../../../../../shared/delivery/delivery-ipc-types'
import { getExternalCodexWriterLocks } from './delivery-client'

const POLL_INTERVAL_MS = 6000

let snapshot: Record<string, DeliveryExternalCodexLock> = {}
const listeners = new Set<() => void>()
let subscriberCount = 0
let pollTimer: ReturnType<typeof setTimeout> | null = null
let inflight: Promise<void> | null = null

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function sameLockMap(
  prev: Record<string, DeliveryExternalCodexLock>,
  next: Record<string, DeliveryExternalCodexLock>
): boolean {
  const prevKeys = Object.keys(prev)
  const nextKeys = Object.keys(next)
  if (prevKeys.length !== nextKeys.length) {
    return false
  }
  for (const key of prevKeys) {
    const a = prev[key]
    const b = next[key]
    if (!b || a.pid !== b.pid || a.holderKind !== b.holderKind || a.holderLabel !== b.holderLabel) {
      return false
    }
  }
  return true
}

export async function refreshExternalCodexLocks(force = false): Promise<void> {
  if (inflight) {
    return inflight
  }
  inflight = (async () => {
    try {
      const next = await getExternalCodexWriterLocks(force)
      if (!sameLockMap(snapshot, next)) {
        snapshot = next
        emit()
      }
    } catch {
      // Ignore transient IPC failures.
    }
  })().finally(() => {
    inflight = null
  })
  return inflight
}

function schedulePoll(): void {
  if (pollTimer !== null || subscriberCount <= 0) {
    return
  }
  pollTimer = setTimeout(() => {
    pollTimer = null
    if (subscriberCount <= 0) {
      return
    }
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void refreshExternalCodexLocks(false).finally(() => {
        schedulePoll()
      })
    } else {
      schedulePoll()
    }
  }, POLL_INTERVAL_MS)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useExternalCodexLocks(enabled = true): Record<string, DeliveryExternalCodexLock> {
  const locks = useSyncExternalStore(subscribe, () => snapshot)

  useEffect(() => {
    if (!enabled) {
      return
    }
    subscriberCount += 1
    void refreshExternalCodexLocks(false).finally(() => {
      schedulePoll()
    })
    return () => {
      subscriberCount = Math.max(0, subscriberCount - 1)
      if (subscriberCount === 0 && pollTimer !== null) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
    }
  }, [enabled])

  return enabled ? locks : {}
}
