import React, { useCallback, useEffect, useState } from 'react'
import { FolderPlus, HardDrive, Pause, Play, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import {
  DeliveryKeyValueRow,
  DeliverySectionCard,
  DeliveryStatusPill
} from '../../components/DeliveryPrimitives'

type ShareConfigRes = {
  roots?: string[]
  scanRoots?: string[]
  projectRoots?: string[]
}

type CliExecutorStatus = {
  running?: boolean
  paused?: boolean
  status?: string
  activeThreads?: number
  runs?: { jobId?: string }[]
}

const STORAGE_RECLAIM_BUCKET_KEYS = [
  'artifactBloat',
  'verificationWorktrees',
  'orphanWorkspaces',
  'finishedTeamDependencies',
  'browserAndRetestCaches'
] as const

type StorageBucket = {
  id: string
  label: string
  totalBytes?: number
  reclaimableBytes?: number
  itemCount?: number
}

type StorageRes = {
  totalBytes?: number
  reclaimableBytes?: number
  buckets?: StorageBucket[]
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val.toFixed(idx > 1 ? 1 : 0)} ${units[idx]}`
}

export function DeliveryGovernanceCards(): React.JSX.Element {
  const [roots, setRoots] = useState<string[]>([])
  const [newRoot, setNewRoot] = useState('')
  const [cliExec, setCliExec] = useState<CliExecutorStatus | null>(null)
  const [storage, setStorage] = useState<StorageRes | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const [shareRes, cliRes, storRes] = await Promise.allSettled([
      deliveryGet<ShareConfigRes>('/api/share/config'),
      deliveryGet<CliExecutorStatus>('/api/cli-executor'),
      deliveryGet<StorageRes>('/api/workspace/storage')
    ])
    if (shareRes.status === 'fulfilled') {
      const list =
        shareRes.value.projectRoots ?? shareRes.value.scanRoots ?? shareRes.value.roots ?? []
      setRoots(Array.isArray(list) ? list : [])
    }
    if (cliRes.status === 'fulfilled') {
      setCliExec(cliRes.value)
    }
    if (storRes.status === 'fulfilled') {
      setStorage(storRes.value)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleRootAction = async (action: 'add-root' | 'remove-root', targetPath: string) => {
    if (!targetPath.trim()) {
      return
    }
    setBusy(action)
    try {
      await deliveryMutate('/api/share/config', {
        body: { action, path: targetPath.trim() },
        confirmed: true
      })
      setNewRoot('')
      toast.success(action === 'add-root' ? '已添加项目扫描根目录' : '已移除扫描目录')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新扫描目录失败')
    } finally {
      setBusy('')
    }
  }

  const handleCliToggle = async (action: 'start' | 'pause') => {
    setBusy(action)
    try {
      await deliveryMutate(`/api/cli-executor/${action}`, { body: {}, confirmed: true })
      toast.success(action === 'start' ? 'CLI 执行器已启动' : 'CLI 执行器已暂停')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '切换 CLI 执行器失败')
    } finally {
      setBusy('')
    }
  }

  const handleReclaim = async (bucketId: string) => {
    if (!window.confirm('确认清理该可回收缓存桶？进行中的会话目录会被自动保护。')) {
      return
    }
    setBusy(bucketId)
    try {
      const payload: Record<string, boolean> = {}
      for (const key of STORAGE_RECLAIM_BUCKET_KEYS) {
        payload[key] = key === bucketId
      }
      await deliveryMutate('/api/workspace/storage/reclaim', {
        body: payload,
        confirmed: true
      })
      toast.success('空间清理完成')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '清理失败')
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <DeliverySectionCard title="本机项目扫描根目录" meta={`${roots.length} 个目录`}>
        <div className="divide-y divide-border/70">
          {roots.map((dir) => (
            <div key={dir} className="flex items-center justify-between gap-2 px-4 py-2 text-2xs">
              <span className="truncate font-mono text-foreground">{dir}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                title="移除扫描目录"
                disabled={Boolean(busy)}
                onClick={() => void handleRootAction('remove-root', dir)}
              >
                <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-3">
          <Input
            value={newRoot}
            onChange={(e) => setNewRoot(e.target.value)}
            placeholder="输入新的本机代码根目录路径，例如 /Users/lzr/Desktop/工作"
            className="h-7 flex-1 font-mono text-2xs md:text-2xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0 gap-1 text-2xs"
            disabled={!newRoot.trim() || Boolean(busy)}
            onClick={() => void handleRootAction('add-root', newRoot)}
          >
            <FolderPlus className="size-3.5" />
            添加目录
          </Button>
        </div>
      </DeliverySectionCard>

      {cliExec ? (
        <DeliverySectionCard
          title="自动化 CLI 执行器控制"
          actions={
            <DeliveryStatusPill
              label={
                cliExec.status === 'running' || cliExec.running
                  ? '运行中'
                  : cliExec.status === 'draining'
                    ? '排空中'
                    : cliExec.status === 'blocked'
                      ? '已阻塞'
                      : cliExec.status === 'paused' || cliExec.paused
                        ? '已暂停'
                        : cliExec.status || '待机'
              }
              tone={
                cliExec.status === 'running' || cliExec.running
                  ? 'success'
                  : cliExec.status === 'blocked'
                    ? 'danger'
                    : cliExec.status === 'draining'
                      ? 'warning'
                      : 'neutral'
              }
            />
          }
        >
          <DeliveryKeyValueRow
            label="活跃执行线程"
            value={`${cliExec.runs?.length ?? cliExec.activeThreads ?? 0}`}
            mono
          />
          <div className="flex justify-end gap-2 border-t border-border px-4 py-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={Boolean(busy)}
              onClick={() => void handleCliToggle('pause')}
            >
              <Pause className="size-3" />
              暂停执行器
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={Boolean(busy)}
              onClick={() => void handleCliToggle('start')}
            >
              <Play className="size-3" />
              启动执行器
            </Button>
          </div>
        </DeliverySectionCard>
      ) : null}

      {storage?.buckets && storage.buckets.length > 0 ? (
        <DeliverySectionCard
          title="工作台存储治理与空间回收"
          meta={`可释放 ${formatBytes(storage.reclaimableBytes)}`}
        >
          <div className="divide-y divide-border/70">
            {storage.buckets.map((bucket) => (
              <div
                key={bucket.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-2xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <HardDrive className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium text-foreground">{bucket.label}</span>
                  <span className="font-mono text-3xs text-muted-foreground">
                    {formatBytes(bucket.reclaimableBytes ?? bucket.totalBytes)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-3xs"
                  disabled={!bucket.reclaimableBytes || Boolean(busy)}
                  onClick={() => void handleReclaim(bucket.id)}
                >
                  清理
                </Button>
              </div>
            ))}
          </div>
        </DeliverySectionCard>
      ) : null}
    </>
  )
}
