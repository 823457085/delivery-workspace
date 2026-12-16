import { describe, expect, it } from 'vitest'
import {
  classifyCodexLockHolder,
  parseLsofLockMatches,
  parseProcessTable
} from './delivery-codex-writer-locks'

describe('delivery-codex-writer-locks', () => {
  it('parses lsof -F pn output and skips hidden coordination lock files', () => {
    const output = [
      'p26337',
      'n/Users/lzr/.codex/thread-writer-locks/.coordination.lock',
      'n/Users/lzr/.codex/thread-writer-locks/01a278f8-4867-7670-b26f-b52420420067.lock',
      'p75100',
      'n/Users/lzr/.codex/thread-writer-locks/01a27839-f6db-75d3-b9d5-a2ddb4164c65.lock'
    ].join('\n')

    const matches = parseLsofLockMatches(output)
    expect(matches).toEqual([
      {
        threadId: '01a278f8-4867-7670-b26f-b52420420067',
        pid: 26337,
        lockPath: '/Users/lzr/.codex/thread-writer-locks/01a278f8-4867-7670-b26f-b52420420067.lock'
      },
      {
        threadId: '01a27839-f6db-75d3-b9d5-a2ddb4164c65',
        pid: 75100,
        lockPath: '/Users/lzr/.codex/thread-writer-locks/01a27839-f6db-75d3-b9d5-a2ddb4164c65.lock'
      }
    ])
  })

  it('classifies Delivery Web, ChatGPT/Codex desktop, terminal CLI, and own app accurately', () => {
    const table = parseProcessTable(
      [
        '53348 53304 /opt/homebrew/bin/node --import ./server/plugins/bootstrap.mjs --import tsx server/index.ts',
        '26337 53348 /Users/lzr/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex app-server --stdio',
        '74972 1 /Users/lzr/Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
        '75026 74972 /Users/lzr/Applications/ChatGPT.app/Contents/Frameworks/Codex (Aperitif)',
        '75100 75026 /Users/lzr/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex app-server',
        '50710 1 -/bin/zsh -l',
        '50728 50710 codex --no-daemon --dangerously-bypass-approvals-and-sandbox',
        '26020 1 /Applications/Delivery Workspace.app/Contents/MacOS/Electron /Applications/Delivery Workspace.app/Contents/Resources/studio',
        '26100 26020 /Applications/Delivery Workspace.app/Contents/Resources/studio/native/provider-exec/orca-provider-exec -- /usr/local/bin/codex app-server'
      ].join('\n')
    )

    const webHolder = classifyCodexLockHolder({
      match: { threadId: 't-web', pid: 26337, lockPath: '/tmp/t-web.lock' },
      processTable: table,
      ownPid: 26020
    })
    expect(webHolder.isOwnApp).toBe(false)
    expect(webHolder.holderKind).toBe('delivery-web')
    expect(webHolder.holderLabel).toContain('Delivery Web')

    const desktopHolder = classifyCodexLockHolder({
      match: { threadId: 't-desk', pid: 75100, lockPath: '/tmp/t-desk.lock' },
      processTable: table,
      ownPid: 26020
    })
    expect(desktopHolder.isOwnApp).toBe(false)
    expect(desktopHolder.holderKind).toBe('codex-desktop')

    const cliHolder = classifyCodexLockHolder({
      match: { threadId: 't-cli', pid: 50728, lockPath: '/tmp/t-cli.lock' },
      processTable: table,
      ownPid: 26020
    })
    expect(cliHolder.isOwnApp).toBe(false)
    expect(cliHolder.holderKind).toBe('codex-cli')

    const ownHolder = classifyCodexLockHolder({
      match: { threadId: 't-own', pid: 26100, lockPath: '/tmp/t-own.lock' },
      processTable: table,
      ownPid: 26020
    })
    expect(ownHolder.isOwnApp).toBe(true)
  })
})
