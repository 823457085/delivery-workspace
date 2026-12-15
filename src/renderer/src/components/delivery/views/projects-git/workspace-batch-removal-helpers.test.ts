import { describe, expect, it } from 'vitest'
import {
  buildBatchDeletePayload,
  classifyBatchPreview,
  getExecutableBatchEntries,
  pickNextProjectPathAfterBatchRemoval,
  pruneSelectedPaths,
  runWithConcurrency,
  summarizeBatchEntries,
  togglePathSelection,
  toggleRangeSelection,
  toggleSelectAllVisible,
  toggleSelectCleanVisible,
  type BatchWorkspaceEntry
} from './workspace-batch-removal-helpers'
import type { WorkspaceRemovalPreview } from './workspace-removal-helpers'

function makeEntry(overrides: Partial<BatchWorkspaceEntry> = {}): BatchWorkspaceEntry {
  return {
    path: '/repos/demo-1',
    displayName: 'demo',
    folderName: 'demo-1',
    branch: 'feature/a',
    clean: true,
    changed: 0,
    status: 'ready',
    included: true,
    preview: {
      path: '/repos/demo-1',
      revision: 'rev-1',
      eligible: true,
      canSchedule: true
    },
    ...overrides
  }
}

describe('workspace-batch-removal-helpers', () => {
  it('classifies preview states into ready, dirty, blocked, or error', () => {
    const clean: WorkspaceRemovalPreview = {
      path: '/repos/a',
      revision: 'rev-a',
      eligible: true,
      canSchedule: true
    }
    const dirty: WorkspaceRemovalPreview = {
      path: '/repos/b',
      revision: 'rev-b',
      eligible: false,
      requiresDiscardChanges: true,
      canSchedule: true,
      reason: '工作区有未提交改动，需手动确认丢弃后删除'
    }
    const blocked: WorkspaceRemovalPreview = {
      path: '/repos/c',
      revision: 'rev-c',
      eligible: false,
      canSchedule: true,
      reason: '工作区有未推送提交，未执行删除'
    }

    expect(classifyBatchPreview(clean)).toEqual({ status: 'ready', included: true })
    expect(classifyBatchPreview(dirty)).toEqual({ status: 'dirty', included: true })
    expect(classifyBatchPreview(blocked)).toEqual({ status: 'blocked', included: false })
    expect(classifyBatchPreview(null, '网络超时')).toEqual({
      status: 'error',
      included: false,
      errorMessage: '网络超时'
    })
  })

  it('filters executable entries based on includeDirty opt-in and individual inclusion', () => {
    const entries: BatchWorkspaceEntry[] = [
      makeEntry({ path: '/repos/clean-1', status: 'ready', included: true }),
      makeEntry({ path: '/repos/clean-unchecked', status: 'ready', included: false }),
      makeEntry({
        path: '/repos/dirty-1',
        folderName: 'dirty-1',
        clean: false,
        changed: 2,
        status: 'dirty',
        included: true,
        preview: {
          path: '/repos/dirty-1',
          revision: 'rev-dirty',
          eligible: false,
          requiresDiscardChanges: true,
          canSchedule: true
        }
      }),
      makeEntry({
        path: '/repos/blocked-1',
        status: 'blocked',
        included: false,
        preview: {
          path: '/repos/blocked-1',
          revision: 'rev-blocked',
          eligible: false,
          canSchedule: false,
          reason: '工作区有未推送提交'
        }
      })
    ]

    expect(getExecutableBatchEntries(entries, false).map((item) => item.path)).toEqual([
      '/repos/clean-1'
    ])
    expect(getExecutableBatchEntries(entries, true).map((item) => item.path)).toEqual([
      '/repos/clean-1',
      '/repos/dirty-1'
    ])
    expect(summarizeBatchEntries(entries, false)).toMatchObject({
      total: 4,
      ready: 2,
      dirty: 1,
      blocked: 1,
      executableCount: 1,
      dirtyExecutableCount: 0
    })
    expect(summarizeBatchEntries(entries, true)).toMatchObject({
      executableCount: 2,
      dirtyExecutableCount: 1
    })
    expect(buildBatchDeletePayload(entries[2]!)).toEqual({
      path: '/repos/dirty-1',
      revision: 'rev-dirty',
      confirmName: 'dirty-1',
      discardChanges: true
    })
  })

  it('supports single toggle, Shift range selection, select-all visible, and clean-only selection', () => {
    const visible = ['/r/1', '/r/2', '/r/3', '/r/4']
    expect(togglePathSelection(['/r/1'], '/r/2')).toEqual(['/r/1', '/r/2'])
    expect(togglePathSelection(['/r/1', '/r/2'], '/r/1')).toEqual(['/r/2'])

    expect(toggleRangeSelection(['/r/1'], visible, '/r/1', '/r/3')).toEqual([
      '/r/1',
      '/r/2',
      '/r/3'
    ])
    expect(toggleRangeSelection(['/r/1', '/r/2', '/r/3'], visible, '/r/2', '/r/3')).toEqual([
      '/r/1'
    ])

    expect(toggleSelectAllVisible(['/outside'], visible)).toEqual(['/outside', ...visible])
    expect(toggleSelectAllVisible(['/outside', ...visible], visible)).toEqual(['/outside'])

    const visibleProjects = [
      { path: '/r/1', clean: true },
      { path: '/r/2', clean: false },
      { path: '/r/3', clean: true }
    ]
    expect(toggleSelectCleanVisible(['/outside', '/r/2'], visibleProjects)).toEqual([
      '/outside',
      '/r/1',
      '/r/3'
    ])
    expect(toggleSelectCleanVisible(['/outside', '/r/1', '/r/3'], visibleProjects)).toEqual([
      '/outside'
    ])
    expect(pruneSelectedPaths(['/r/1', '/r/gone'], new Set(['/r/1']))).toEqual(['/r/1'])
  })

  it('picks a sensible next selected project after batch removal', () => {
    const projects = [
      { path: '/r/a-1', projectId: 'a' },
      { path: '/r/a-2', projectId: 'a' },
      { path: '/r/a-3', projectId: 'a' },
      { path: '/r/b-1', projectId: 'b' }
    ]

    expect(pickNextProjectPathAfterBatchRemoval(projects, ['/r/a-1'], '/r/b-1')).toBe('/r/b-1')
    expect(pickNextProjectPathAfterBatchRemoval(projects, ['/r/a-1', '/r/a-2'], '/r/a-2')).toBe(
      '/r/a-3'
    )
    expect(
      pickNextProjectPathAfterBatchRemoval(projects, ['/r/a-1', '/r/a-2', '/r/a-3'], '/r/a-1')
    ).toBe('/r/b-1')
    expect(
      pickNextProjectPathAfterBatchRemoval(
        projects,
        ['/r/a-1', '/r/a-2', '/r/a-3', '/r/b-1'],
        '/r/a-1'
      )
    ).toBe('')
  })

  it('respects concurrency limit and early stop flag', async () => {
    let active = 0
    let maxActive = 0
    const processed: number[] = []
    await runWithConcurrency(
      [1, 2, 3, 4, 5, 6],
      2,
      async (item) => {
        active += 1
        maxActive = Math.max(maxActive, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        processed.push(item)
        active -= 1
      },
      () => processed.length >= 3
    )
    expect(maxActive).toBeLessThanOrEqual(2)
    expect(processed.length).toBeGreaterThanOrEqual(3)
    expect(processed.length).toBeLessThan(6)
  })
})
