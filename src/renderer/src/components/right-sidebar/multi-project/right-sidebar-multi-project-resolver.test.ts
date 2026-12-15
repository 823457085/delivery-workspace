import { beforeEach, describe, expect, it } from 'vitest'
import type { DeliveryProjectGroup } from '@/components/delivery/lib/delivery-project-catalog'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import {
  isTransientTempFilePath,
  resolveRightSidebarProjects
} from './right-sidebar-multi-project-resolver'
import {
  clearNativeChatTouchedFiles,
  deactivateNativeChatTouchedFiles,
  getRightSidebarInspectedProjectSnapshot,
  getRightSidebarSessionPathsSnapshot,
  pruneClosedRightSidebarReporters,
  reportNativeChatTouchedFiles,
  resetRightSidebarMultiProjectStoreForTests,
  setRightSidebarInspectedProject
} from './right-sidebar-multi-project-store'

function makeRepo(id: string, path: string, displayName: string): Repo {
  return {
    id,
    path,
    displayName,
    badgeColor: '#666',
    addedAt: 1,
    kind: 'git'
  }
}

function makeWorktree(id: string, repoId: string, path: string, branch = 'main'): Worktree {
  return {
    id,
    repoId,
    path,
    head: 'abc',
    branch,
    isBare: false,
    isMainWorktree: true,
    displayName: branch,
    comment: '',
    linkedIssue: null,
    linkedLinearIssue: null,
    linkedPR: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1
  }
}

function makeStatus(path: string): GitStatusEntry {
  return { path, status: 'modified', area: 'unstaged' }
}

describe('resolveRightSidebarProjects', () => {
  const imRepo = makeRepo('repo-im', '/Users/lzr/Desktop/工作/IM/web-im-2.0', '在线客服 Web IM')
  const imWorktree = makeWorktree(
    'wt-im',
    'repo-im',
    '/Users/lzr/Desktop/工作/IM/web-im-2.0',
    'prod'
  )

  const catalogGroups: DeliveryProjectGroup[] = [
    {
      key: 'apex-admin',
      name: 'Apex 管理后台',
      badge: 'A',
      repository: 'git@example:apex-admin.git',
      primaryPath: '/Users/lzr/Desktop/apex-09/OPAY-420',
      primaryBranch: 'master',
      clean: false,
      hasRealMainCheckout: true,
      checkouts: [
        {
          path: '/Users/lzr/Desktop/apex-09/OPAY-420',
          branch: 'master',
          clean: false,
          displayName: 'Apex 管理后台',
          repository: 'git@example:apex-admin.git',
          folderName: 'OPAY-420',
          isTaskWorktree: false
        }
      ]
    },
    {
      key: 'merchant-front',
      name: '商家前端',
      badge: '商',
      repository: 'git@example:merchant-front.git',
      primaryPath: '/Users/lzr/Desktop/工作/App/merchant-front',
      primaryBranch: 'master',
      clean: false,
      hasRealMainCheckout: true,
      checkouts: [
        {
          path: '/Users/lzr/Desktop/工作/App/merchant-front',
          branch: 'master',
          clean: false,
          displayName: '商家前端',
          repository: 'git@example:merchant-front.git',
          folderName: 'merchant-front',
          isTaskWorktree: false
        },
        {
          path: '/Users/lzr/Desktop/工作/App/merchant-front-tasks/vms-748',
          branch: 'feature/vms-748',
          clean: false,
          displayName: '商家前端',
          repository: 'git@example:merchant-front.git',
          folderName: 'vms-748',
          isTaskWorktree: true
        }
      ]
    },
    {
      key: 'unrelated-dirty',
      name: '无关脏仓库',
      badge: '无',
      repository: 'git@example:unrelated.git',
      primaryPath: '/Users/lzr/Desktop/工作/unrelated-dirty',
      primaryBranch: 'dev',
      clean: false,
      hasRealMainCheckout: true,
      checkouts: [
        {
          path: '/Users/lzr/Desktop/工作/unrelated-dirty',
          branch: 'dev',
          clean: false,
          displayName: '无关脏仓库',
          repository: 'git@example:unrelated.git',
          folderName: 'unrelated-dirty',
          isTaskWorktree: false
        }
      ]
    },
    {
      key: 'shell-edited-dirty',
      name: '商家 PC',
      badge: 'PC',
      repository: 'git@example:merchant-pc.git',
      primaryPath: '/Users/lzr/Desktop/工作/PC/merchant-pc',
      primaryBranch: 'i18n-test',
      clean: false,
      hasRealMainCheckout: true,
      checkouts: [
        {
          path: '/Users/lzr/Desktop/工作/PC/merchant-pc',
          branch: 'i18n-test',
          clean: false,
          displayName: '商家 PC',
          repository: 'git@example:merchant-pc.git',
          folderName: 'merchant-pc',
          isTaskWorktree: false
        }
      ]
    }
  ]

  it('includes only projects touched or shell-mutated in this session and excludes unrelated dirty repos', () => {
    const result = resolveRightSidebarProjects({
      activeWorktree: imWorktree,
      activeRepo: imRepo,
      repos: [imRepo],
      worktreesByRepo: { 'repo-im': [imWorktree] },
      gitStatusByWorktree: { 'wt-im': [makeStatus('vite.config.ts'), makeStatus('.env.test')] },
      catalogGroups,
      touchedFilePaths: [
        '.env.test',
        '/Users/lzr/Desktop/apex-09/OPAY-420/.env.i18n-test',
        '/Users/lzr/Desktop/apex-09/OPAY-420/.env.test',
        '/Users/lzr/Desktop/工作/App/merchant-front/.env.i18n-test',
        '/Users/lzr/Desktop/工作/App/merchant-front/.env.test',
        '/var/folders/qd/1svfjz9x/T/gbp1537-i18n/dist/index.js'
      ],
      referencedFilePaths: ['/Users/lzr/Desktop/工作/PC/merchant-pc/.env.i18n-test']
    })

    expect(result.sessionProjects.map((item) => item.displayName)).toEqual([
      '在线客服 Web IM',
      '商家前端',
      'Apex 管理后台 · OPAY-420',
      '商家 PC'
    ])
    expect(result.sessionProjects.some((item) => item.displayName === '无关脏仓库')).toBe(false)
    expect(result.sessionProjects[0]).toMatchObject({
      isPrimary: true,
      touchedFileCount: 1,
      gitChangeCount: 2,
      worktreeId: 'wt-im'
    })
    expect(result.sessionProjects[1]).toMatchObject({
      path: '/Users/lzr/Desktop/工作/App/merchant-front',
      touchedFileCount: 2,
      isPrimary: false,
      inSession: true
    })
    expect(result.sessionProjects[2]).toMatchObject({
      path: '/Users/lzr/Desktop/apex-09/OPAY-420',
      touchedFileCount: 2,
      branch: 'master'
    })
    expect(result.sessionProjects[3]).toMatchObject({
      path: '/Users/lzr/Desktop/工作/PC/merchant-pc',
      touchedFileCount: 0,
      dirty: true
    })
  })

  it('collapses unmatched nested directories outside known repos and ignores temp paths', () => {
    expect(isTransientTempFilePath('/var/folders/qd/tmp/a.js')).toBe(true)
    expect(isTransientTempFilePath('/tmp/test.txt')).toBe(true)
    expect(isTransientTempFilePath('/Users/lzr/Desktop/new-repo/src/a.ts')).toBe(false)

    const result = resolveRightSidebarProjects({
      activeWorktree: imWorktree,
      activeRepo: imRepo,
      repos: [imRepo],
      worktreesByRepo: { 'repo-im': [imWorktree] },
      gitStatusByWorktree: {},
      catalogGroups: [],
      touchedFilePaths: [
        '/Users/lzr/Desktop/new-repo/.env',
        '/Users/lzr/Desktop/new-repo/src/index.ts',
        '/tmp/discard-me.log'
      ]
    })

    expect(result.sessionProjects).toHaveLength(2)
    expect(result.sessionProjects[1]).toMatchObject({
      path: '/Users/lzr/Desktop/new-repo',
      displayName: 'new-repo',
      touchedFileCount: 2
    })
  })
})

describe('right-sidebar-multi-project-store lifecycle', () => {
  beforeEach(() => {
    resetRightSidebarMultiProjectStoreForTests()
  })

  it('retains last active chat touched files across Activity hide until the tab closes', () => {
    reportNativeChatTouchedFiles(
      'wt-im::tab-1',
      'wt-im',
      ['/a/one.ts', '/b/two.ts'],
      [],
      true,
      'tab-1'
    )
    expect(getRightSidebarSessionPathsSnapshot('wt-im')).toEqual({
      touchedFiles: ['/a/one.ts', '/b/two.ts'],
      referencedPaths: []
    })

    // React 19 <Activity mode="hidden"> deactivates chat when opening a diff tab, while the chat tab stays open
    deactivateNativeChatTouchedFiles('wt-im::tab-1')
    expect(getRightSidebarSessionPathsSnapshot('wt-im').touchedFiles).toEqual([
      '/a/one.ts',
      '/b/two.ts'
    ])

    // Closing the chat tab prunes its cached session paths
    pruneClosedRightSidebarReporters('wt-im', new Set(['tab-diff-only']))
    expect(getRightSidebarSessionPathsSnapshot('wt-im')).toEqual({
      touchedFiles: [],
      referencedPaths: []
    })

    // Switching to another visible chat replaces the visible set
    reportNativeChatTouchedFiles(
      'wt-im::chat-2',
      'wt-im',
      ['/c/three.ts'],
      ['/d/four.ts'],
      true,
      'tab-2'
    )
    expect(getRightSidebarSessionPathsSnapshot('wt-im')).toEqual({
      touchedFiles: ['/c/three.ts'],
      referencedPaths: ['/d/four.ts']
    })

    clearNativeChatTouchedFiles('wt-im::chat-2')
    expect(getRightSidebarSessionPathsSnapshot('wt-im')).toEqual({
      touchedFiles: [],
      referencedPaths: []
    })

    setRightSidebarInspectedProject('wt-im', '/Users/lzr/Desktop/apex-09/OPAY-420/')
    expect(getRightSidebarInspectedProjectSnapshot('wt-im')).toBe(
      '/Users/lzr/Desktop/apex-09/OPAY-420'
    )
    setRightSidebarInspectedProject('wt-im', null)
    expect(getRightSidebarInspectedProjectSnapshot('wt-im')).toBeNull()
  })
})
