import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import {
  agentSessionLeaseFixture,
  agentSessionRecordFixture
} from '../../../../shared/agent-session/lifecycle/records/agent-session-record.test-fixture'
import type { Repo } from '../../../../shared/repository/repo-types'
import { rekeyAgentSessionRecordWorkspaces } from '../../agent-session/records/agent-session-workspace-rekey'
import { StructuredWorkspaceUnavailable } from './structured-workspace-authority'
import {
  collectOrphanedLocalRepoWorktreePairs,
  resolveOrphanedLocalGitWorktreeTarget,
  resolveOrphanedLocalRepoWorkspaceTarget
} from './orphaned-repo-workspace-rekey'
import { STRUCTURED_AGENT_SESSION_REVEAL_METHODS } from '../../rpc/methods/structured-sessions/conversation/structured-agent-session-reveal'
import { setStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'

type TestStructuredSessionHost = NonNullable<Parameters<typeof setStructuredAgentSessionHost>[0]>
import { availableRevealWorkspace } from './structured-workspace-authority.test-fixture'

const OLD_REPO_ID = 'da743992-d20e-496c-a8b6-9967b23f0518'
const NEW_REPO_ID = '991630c2-556e-4217-b615-673b7cdce164'
const LIVE_PATH = '/Users/lzr/Desktop/工作/Apex/thor-admin2.0'

const localGitRepo: Repo = {
  id: NEW_REPO_ID,
  path: LIVE_PATH,
  displayName: 'Apex 管理后台',
  badgeColor: '',
  addedAt: 0,
  kind: 'git'
}

describe('orphaned local repo workspace rekey', () => {
  afterEach(() => {
    setStructuredAgentSessionHost(null)
  })

  it('matches an orphaned local chat record to a unique live local repo at the same path', () => {
    const target = resolveOrphanedLocalRepoWorkspaceTarget([localGitRepo], {
      executionHostId: 'local',
      wslDistro: null,
      workspaceId: `${OLD_REPO_ID}::${LIVE_PATH}`
    })
    expect(target).toBe(`${NEW_REPO_ID}::${LIVE_PATH}`)
  })

  it('ignores non-orphaned, remote-host, and ambiguous repo matches', () => {
    const liveOldRepo: Repo = { ...localGitRepo, id: OLD_REPO_ID }
    expect(
      resolveOrphanedLocalRepoWorkspaceTarget([liveOldRepo, localGitRepo], {
        executionHostId: 'local',
        wslDistro: null,
        workspaceId: `${OLD_REPO_ID}::${LIVE_PATH}`
      })
    ).toBeNull()

    expect(
      resolveOrphanedLocalRepoWorkspaceTarget([localGitRepo], {
        executionHostId: 'ssh:box',
        wslDistro: null,
        workspaceId: `${OLD_REPO_ID}::${LIVE_PATH}`
      })
    ).toBeNull()

    const duplicateRepo: Repo = { ...localGitRepo, id: '11111111-1111-4111-8111-111111111111' }
    expect(
      resolveOrphanedLocalRepoWorkspaceTarget([localGitRepo, duplicateRepo], {
        executionHostId: 'local',
        wslDistro: null,
        workspaceId: `${OLD_REPO_ID}::${LIVE_PATH}`
      })
    ).toBeNull()
  })

  it('matches an orphaned linked git worktree chat to its re-added local git repo', async () => {
    const linkedPath = `${LIVE_PATH}-tasks/feature-a`
    const target = await resolveOrphanedLocalGitWorktreeTarget(
      [localGitRepo],
      {
        executionHostId: 'local',
        wslDistro: null,
        workspaceId: `${OLD_REPO_ID}::${linkedPath}`
      },
      async () => ({
        ok: true,
        worktrees: [
          {
            path: LIVE_PATH,
            head: 'a',
            branch: 'refs/heads/master',
            isBare: false,
            isMainWorktree: true
          },
          {
            path: linkedPath,
            head: 'b',
            branch: 'refs/heads/feature-a',
            isBare: false,
            isMainWorktree: false
          }
        ]
      })
    )
    expect(target).toBe(`${NEW_REPO_ID}::${linkedPath}`)
  })

  it('deduplicates orphaned workspaceId pairs across multiple saved records', () => {
    const loc = {
      executionHostId: 'local' as const,
      wslDistro: null,
      workspaceId: `${OLD_REPO_ID}::${LIVE_PATH}`,
      workspaceKind: 'git-worktree' as const
    }
    expect(
      collectOrphanedLocalRepoWorktreePairs([localGitRepo], [{ location: loc }, { location: loc }])
    ).toEqual([[`${OLD_REPO_ID}::${LIVE_PATH}`, `${NEW_REPO_ID}::${LIVE_PATH}`]])
  })

  it('agentSession.reveal auto-rekeys an orphaned local repo session and opens it on the live repo', async () => {
    const sessionId = '51c3a188-ea65-44a9-8f1a-8327871a7233'
    const oldWorkspaceId = `${OLD_REPO_ID}::${LIVE_PATH}`
    const newWorkspaceId = `${NEW_REPO_ID}::${LIVE_PATH}`
    const baseRecord = agentSessionRecordFixture(agentSessionLeaseFixture({ sessionId }))
    const records = new Map<string, AgentSessionRecord>([
      [
        sessionId,
        {
          ...baseRecord,
          provider: 'codex',
          location: {
            executionHostId: 'local',
            wslDistro: null,
            workspaceId: oldWorkspaceId,
            workspaceKind: 'git-worktree'
          }
        }
      ]
    ])

    const host = {
      sessionAgent: () => 'codex',
      getSessionTabId: () => null,
      revealSession: vi.fn(async () => ({
        sessionId,
        workspaceId: oldWorkspaceId,
        agent: 'codex' as const,
        readable: true
      })),
      deps: {
        store: {
          getConversation: (id: string) => records.get(id) ?? null,
          getRecord: (id: string) => records.get(id) ?? null,
          isSessionTabVisible: () => true
        }
      },
      tabs: {
        rekeyWorkspaceLocations: vi.fn()
      }
    } as unknown as TestStructuredSessionHost
    setStructuredAgentSessionHost(host)

    const publishTab = vi.fn(async (input: { capture?: (surface: unknown) => void }) => {
      input.capture?.({ tableId: null, presentation: { raw: null, saved: [] } })
    })
    const runtime = {
      answerLayoutWrite: async <T>(fn: () => Promise<T>) => fn(),
      supportsStructuredAgentSessions: () => true,
      ensureStructuredAgentSessionHost: vi.fn(async () => {}),
      prepareStructuredAgentSessionRevealWorkspace: vi.fn(async (loc: { workspaceId: string }) => {
        if (loc.workspaceId === oldWorkspaceId) {
          throw new StructuredWorkspaceUnavailable('removed', 'project')
        }
        return availableRevealWorkspace(loc as never)
      }),
      tryRekeyOrphanedLocalRepoSession: vi.fn(async (loc: { workspaceId: string }) => {
        if (loc.workspaceId !== oldWorkspaceId) {
          return false
        }
        rekeyAgentSessionRecordWorkspaces(records, [
          {
            fromWorkspaceId: oldWorkspaceId,
            toWorkspaceId: newWorkspaceId,
            toWorkspaceKind: 'git-worktree',
            executionHostId: 'local',
            toWslDistro: null
          }
        ])
        return true
      }),
      publishStructuredAgentSessionTab: publishTab,
      currentLocalStructuredSessionPresentation: () => null,
      markBotThreadSeen: vi.fn()
    }

    const revealMethod = STRUCTURED_AGENT_SESSION_REVEAL_METHODS[0]
    const result = await revealMethod.handler({ sessionId }, {
      runtime,
      callerScope: { kind: 'host' }
    } as never)

    expect(result).toEqual({
      ok: true,
      sessionId,
      workspaceId: newWorkspaceId,
      agent: 'codex',
      readable: true
    })
    expect(publishTab).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId, workspaceId: newWorkspaceId })
    )
  })

  it('agentSession.reveal still returns agent_session_workspace_removed when no live repo matches', async () => {
    const sessionId = '51c3a188-ea65-44a9-8f1a-8327871a7233'
    const oldWorkspaceId = `${OLD_REPO_ID}::${LIVE_PATH}`
    const baseRecord = agentSessionRecordFixture(agentSessionLeaseFixture({ sessionId }))
    const record: AgentSessionRecord = {
      ...baseRecord,
      provider: 'codex',
      location: {
        executionHostId: 'local',
        wslDistro: null,
        workspaceId: oldWorkspaceId,
        workspaceKind: 'git-worktree'
      }
    }

    const host = {
      sessionAgent: () => 'codex',
      getSessionTabId: () => null,
      revealSession: vi.fn(async () => ({
        sessionId,
        workspaceId: oldWorkspaceId,
        agent: 'codex' as const,
        readable: true
      })),
      deps: {
        store: {
          getConversation: () => record,
          getRecord: () => record,
          isSessionTabVisible: () => true
        }
      },
      tabs: { rekeyWorkspaceLocations: vi.fn() }
    } as unknown as TestStructuredSessionHost
    setStructuredAgentSessionHost(host)

    const runtime = {
      answerLayoutWrite: async <T>(fn: () => Promise<T>) => fn(),
      supportsStructuredAgentSessions: () => true,
      ensureStructuredAgentSessionHost: vi.fn(async () => {}),
      prepareStructuredAgentSessionRevealWorkspace: vi.fn(async () => {
        throw new StructuredWorkspaceUnavailable('removed', 'project')
      }),
      tryRekeyOrphanedLocalRepoSession: vi.fn(async () => false),
      publishStructuredAgentSessionTab: vi.fn(),
      currentLocalStructuredSessionPresentation: () => null,
      markBotThreadSeen: vi.fn()
    }

    const revealMethod = STRUCTURED_AGENT_SESSION_REVEAL_METHODS[0]
    const result = await revealMethod.handler({ sessionId }, {
      runtime,
      callerScope: { kind: 'host' }
    } as never)

    expect(result).toEqual({
      ok: false,
      refusal: {
        code: 'agent_session_workspace_removed',
        message: 'This workspace is no longer available.',
        details: { workspaceKind: 'project' }
      }
    })
  })
})
