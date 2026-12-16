import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildSshReverseTunnelArgs, deriveTunnelPublicUrl } from './delivery-mobile-web-tunnel-args'
import { DeliveryMobileWebTunnelManager } from './delivery-mobile-web-tunnel'

class FakeChildProcess extends EventEmitter {
  pid = 42424
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  stdout = new EventEmitter()
  stderr = new EventEmitter()

  kill(signal?: NodeJS.Signals): boolean {
    this.signalCode = signal ?? 'SIGTERM'
    queueMicrotask(() => {
      this.emit('exit', null, this.signalCode)
    })
    return true
  }

  failWith(code: number, stderrLine: string): void {
    this.stderr.emit('data', `${stderrLine}\n`)
    this.exitCode = code
    this.emit('exit', code, null)
  }
}

describe('delivery-mobile-web-tunnel', () => {
  it('builds safe ssh -R arguments and rejects malformed targets', () => {
    const args = buildSshReverseTunnelArgs(
      {
        sshTarget: 'root@47.99.1.2',
        sshPort: 2222,
        identityFile: '~/.ssh/id_ed25519',
        remoteBindHost: '127.0.0.1',
        remotePort: 5298,
        publicUrl: 'https://delivery.example.com'
      },
      5298
    )
    expect(args).toContain('BatchMode=yes')
    expect(args).toContain('ExitOnForwardFailure=yes')
    expect(args).toContain('-p')
    expect(args).toContain('2222')
    expect(args).toContain('-R')
    expect(args).toContain('127.0.0.1:5298:127.0.0.1:5298')
    expect(args.at(-1)).toBe('root@47.99.1.2')

    expect(() =>
      buildSshReverseTunnelArgs(
        {
          sshTarget: 'root@1.2.3.4; rm -rf /',
          sshPort: 22,
          identityFile: '',
          remoteBindHost: '127.0.0.1',
          remotePort: 5298,
          publicUrl: ''
        },
        5298
      )
    ).toThrow()
  })

  it('derives public URL from explicit URL or 0.0.0.0 direct bind', () => {
    expect(
      deriveTunnelPublicUrl({
        sshTarget: 'root@47.99.1.2',
        sshPort: 22,
        identityFile: '',
        remoteBindHost: '127.0.0.1',
        remotePort: 5298,
        publicUrl: 'https://delivery.example.com'
      })
    ).toBe('https://delivery.example.com')

    expect(
      deriveTunnelPublicUrl({
        sshTarget: 'root@47.99.1.2',
        sshPort: 22,
        identityFile: '',
        remoteBindHost: '0.0.0.0',
        remotePort: 15298,
        publicUrl: ''
      })
    ).toBe('http://47.99.1.2:15298')

    expect(
      deriveTunnelPublicUrl({
        sshTarget: 'root@47.99.1.2',
        sshPort: 22,
        identityFile: '',
        remoteBindHost: '127.0.0.1',
        remotePort: 5298,
        publicUrl: ''
      })
    ).toBe('')
  })

  it('transitions to connected when ssh stays alive and surfaces auth errors cleanly', async () => {
    let activeProc: FakeChildProcess | null = null
    const manager = new DeliveryMobileWebTunnelManager({
      readyDelayMs: 40,
      spawnImpl: () => {
        activeProc = new FakeChildProcess()
        return activeProc as unknown as ChildProcess
      }
    })

    const connected = await manager.start(5298, {
      sshTarget: 'root@47.99.1.2',
      remoteBindHost: '127.0.0.1',
      remotePort: 5298,
      publicUrl: 'https://delivery.example.com'
    })
    expect(connected.state).toBe('connected')
    expect(connected.effectivePublicUrl).toBe('https://delivery.example.com')

    const stopped = await manager.stop()
    expect(stopped.state).toBe('stopped')
    expect(stopped.effectivePublicUrl).toBe('')

    const failingManager = new DeliveryMobileWebTunnelManager({
      readyDelayMs: 120,
      spawnImpl: () => {
        const proc = new FakeChildProcess()
        setTimeout(() => {
          proc.failWith(255, 'root@47.99.1.2: Permission denied (publickey).')
        }, 10)
        return proc as unknown as ChildProcess
      }
    })

    const failed = await failingManager.start(5298, {
      sshTarget: 'root@47.99.1.2',
      remoteBindHost: '127.0.0.1',
      remotePort: 5298,
      publicUrl: ''
    })
    expect(failed.state).toBe('error')
    expect(failed.lastError).toContain('SSH 密钥认证失败')
    expect(activeProc).toBeTruthy()
  })
})
