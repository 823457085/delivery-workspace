import '../assets/renderer.css'
import './mobile-delivery.css'

import React, { Component, StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { installMobileDeliveryWebBridge } from './mobile-delivery-web-bridge'
import { MobileDeliveryApp } from './MobileDeliveryApp'

installMobileDeliveryWebBridge()

type BoundaryState = {
  error: Error | null
}

class MobileErrorBoundary extends Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="flex h-dvh items-center justify-center bg-background p-6 text-foreground">
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-border bg-card p-5 text-center">
            <h1 className="text-sm font-semibold">移动端页面渲染异常</h1>
            <p className="break-all font-mono text-2xs text-muted-foreground">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"
            >
              重新加载
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Mobile delivery root element not found.')
}

ReactDOM.createRoot(rootElement).render(
  <StrictMode>
    <MobileErrorBoundary>
      <TooltipProvider delayDuration={300}>
        <MobileDeliveryApp />
        <Toaster position="top-center" richColors />
      </TooltipProvider>
    </MobileErrorBoundary>
  </StrictMode>
)
