import React, { useState } from 'react'
import { ExternalLink, Lock, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { openDeliveryExternalUrl } from '@/components/delivery/lib/delivery-client'
import {
  refreshExternalCodexLocks,
  useExternalCodexLocks
} from '@/components/delivery/lib/external-codex-locks-store'

export function ExternalCodexLockBanner({
  agent,
  isWorking,
  threadId
}: {
  agent: string
  isWorking: boolean
  threadId?: string | null
}): React.JSX.Element | null {
  const enabled = agent === 'codex' && Boolean(threadId) && !isWorking
  const locks = useExternalCodexLocks(enabled)
  const [checking, setChecking] = useState(false)

  if (!enabled || !threadId) {
    return null
  }
  const lock = locks[threadId]
  if (!lock) {
    return null
  }

  const handleRefresh = async (): Promise<void> => {
    setChecking(true)
    try {
      await refreshExternalCodexLocks(true)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div
      role="status"
      data-external-codex-lock-banner=""
      className="mx-3 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Lock className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
        <div className="min-w-0 space-y-0.5">
          <div className="font-medium text-amber-600 dark:text-amber-300">
            此会话正由外部进程运行 / 锁定：{lock.holderLabel}（PID {lock.pid}）
          </div>
          <div className="text-muted-foreground">
            当前页面展示的是历史快照，直接发送会触发写入锁冲突。请先在对应端等待完成或停止后再继续。
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {lock.holderKind === 'delivery-web' ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => void openDeliveryExternalUrl('http://127.0.0.1:5288')}
          >
            <ExternalLink className="size-3" />
            打开 Web 版
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          disabled={checking}
          onClick={() => void handleRefresh()}
        >
          <RefreshCw className={`size-3 ${checking ? 'animate-spin' : ''}`} />
          重新检测
        </Button>
      </div>
    </div>
  )
}
