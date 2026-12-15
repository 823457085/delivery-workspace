import { describe, expect, it } from 'vitest'
import {
  buildDeleteWorkspacePayload,
  buildScheduleWorkspacePayload,
  getWorkspaceFolderName,
  pickNextProjectPathAfterRemoval,
  toDateTimeLocalValue,
  type WorkspaceRemovalPreview
} from './workspace-removal-helpers'

const cleanPreview: WorkspaceRemovalPreview = {
  path: '/Users/lzr/Desktop/工作/多语言/http-timeout-60s-20261022',
  revision: 'rev-123',
  eligible: true,
  canSchedule: true,
  ignoredFiles: ['auto-imports.d.ts']
}

describe('workspace-removal-helpers', () => {
  it('extracts folder basename with or without trailing slashes', () => {
    expect(getWorkspaceFolderName('/Users/lzr/Desktop/工作/多语言/http-timeout-60s-20261022')).toBe(
      'http-timeout-60s-20261022'
    )
    expect(getWorkspaceFolderName('/tmp/demo///')).toBe('demo')
    expect(getWorkspaceFolderName('  ')).toBe('')
  })

  it('builds strict delete payload only when folder name matches and workspace is removable', () => {
    expect(buildDeleteWorkspacePayload(cleanPreview, 'wrong-name')).toBeNull()
    expect(buildDeleteWorkspacePayload(cleanPreview, 'http-timeout-60s-20261022')).toEqual({
      path: cleanPreview.path,
      revision: 'rev-123',
      confirmName: 'http-timeout-60s-20261022'
    })

    const dirtyPreview: WorkspaceRemovalPreview = {
      ...cleanPreview,
      eligible: false,
      requiresDiscardChanges: true,
      reason: '工作区有未提交改动，需手动确认丢弃后删除'
    }
    expect(buildDeleteWorkspacePayload(dirtyPreview, 'http-timeout-60s-20261022')).toEqual({
      path: cleanPreview.path,
      revision: 'rev-123',
      confirmName: 'http-timeout-60s-20261022',
      discardChanges: true
    })

    const blockedPreview: WorkspaceRemovalPreview = {
      ...cleanPreview,
      eligible: false,
      reason: '工作区有未推送提交，未执行删除'
    }
    expect(buildDeleteWorkspacePayload(blockedPreview, 'http-timeout-60s-20261022')).toBeNull()
  })

  it('builds strict schedule payload only for future timestamps and matching folder name', () => {
    const nowMs = Date.parse('2026-12-14T13:00:00.000Z')
    const futureLocal = toDateTimeLocalValue(new Date(nowMs + 2 * 60 * 60 * 1000))
    const pastLocal = toDateTimeLocalValue(new Date(nowMs - 60 * 60 * 1000))

    expect(
      buildScheduleWorkspacePayload(cleanPreview, pastLocal, 'http-timeout-60s-20261022', nowMs)
    ).toBeNull()
    expect(buildScheduleWorkspacePayload(cleanPreview, futureLocal, 'wrong', nowMs)).toBeNull()

    const payload = buildScheduleWorkspacePayload(
      cleanPreview,
      futureLocal,
      'http-timeout-60s-20261022',
      nowMs
    )
    expect(payload).not.toBeNull()
    expect(payload?.path).toBe(cleanPreview.path)
    expect(payload?.revision).toBe('rev-123')
    expect(payload?.confirmName).toBe('http-timeout-60s-20261022')
    expect(Date.parse(payload!.deleteAt)).toBeGreaterThan(nowMs)
  })

  it('prefers sibling workspace from same projectId after removal, then adjacent item', () => {
    const list = [
      { path: '/repo/a-1', projectId: 'proj-a' },
      { path: '/repo/a-2', projectId: 'proj-a' },
      { path: '/repo/b-1', projectId: 'proj-b' }
    ]
    expect(pickNextProjectPathAfterRemoval(list, '/repo/a-2')).toBe('/repo/a-1')
    expect(pickNextProjectPathAfterRemoval(list, '/repo/b-1')).toBe('/repo/a-2')
    expect(pickNextProjectPathAfterRemoval([{ path: '/repo/only' }], '/repo/only')).toBe('')
  })
})
