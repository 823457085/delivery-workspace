import React, { useEffect } from 'react'
import { T3SideChatDrawer } from './T3SideChatDrawer'
import { UnifiedNewSessionModal } from './UnifiedNewSessionModal'
import { setT3SideChatOpen, toggleT3SideChatOpen, useT3SideChatOpen } from './t3-thread-state'

/** Root-level Delivery Workspace overlays that persist across sidebar tab and view switches. */
export function DeliveryAppOverlays(): React.JSX.Element {
  const sideChatOpen = useT3SideChatOpen()

  useEffect(() => {
    const isMac = navigator.userAgent.includes('Mac')
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest('[data-shortcut-recorder-active]'))
      ) {
        return
      }
      const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
      if (mod && event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        toggleT3SideChatOpen()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      <UnifiedNewSessionModal />
      <T3SideChatDrawer open={sideChatOpen} onClose={() => setT3SideChatOpen(false)} />
    </>
  )
}
