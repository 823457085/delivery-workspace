import os from 'node:os'
import path from 'node:path'
import type { DeliveryMobileWebTunnelConfig } from '../../shared/delivery/delivery-ipc-types'

export function validateSshTarget(target: string): string {
  const trimmed = target.trim()
  if (!trimmed) {
    throw new Error('请填写服务器 SSH 目标（例如 root@1.2.3.4 或 ~/.ssh/config 别名）')
  }
  if (trimmed.startsWith('-') || /[\s;&|`$<>\\'"\r\n]/.test(trimmed)) {
    throw new Error('SSH 目标格式无效，请不要包含空格或特殊命令字符')
  }
  return trimmed
}

export function expandIdentityFilePath(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    return ''
  }
  if (/[\r\n\0]/.test(trimmed)) {
    throw new Error('私钥路径格式无效')
  }
  if (trimmed === '~' || trimmed.startsWith('~/')) {
    return path.join(os.homedir(), trimmed.slice(2))
  }
  return trimmed
}

export function deriveTunnelPublicUrl(config: DeliveryMobileWebTunnelConfig): string {
  if (config.publicUrl) {
    return config.publicUrl
  }
  const target = config.sshTarget.trim()
  if (!target) {
    return ''
  }
  const hostPart = target.includes('@') ? target.slice(target.indexOf('@') + 1) : target
  const looksRoutableHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostPart) || hostPart.includes('.')
  if (!looksRoutableHost) {
    return ''
  }
  if (config.remoteBindHost === '0.0.0.0') {
    return `http://${hostPart}:${config.remotePort}`
  }
  return ''
}

export function buildSshReverseTunnelArgs(
  config: DeliveryMobileWebTunnelConfig,
  localPort: number
): string[] {
  const target = validateSshTarget(config.sshTarget)
  const identityFile = expandIdentityFilePath(config.identityFile)
  const args = [
    '-N',
    '-T',
    '-o',
    'BatchMode=yes',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=15',
    '-o',
    'ServerAliveCountMax=3',
    '-o',
    'ConnectTimeout=10',
    '-o',
    'StrictHostKeyChecking=accept-new',
    '-p',
    String(config.sshPort)
  ]
  if (identityFile) {
    args.push('-i', identityFile)
  }
  args.push(
    '-R',
    `${config.remoteBindHost}:${config.remotePort}:127.0.0.1:${localPort}`,
    '--',
    target
  )
  return args
}

export function summarizeSshError(stderrLines: string[], exitCode: number | null): string {
  const joined = stderrLines.join('\n')
  if (/Permission denied/i.test(joined)) {
    return 'SSH 密钥认证失败（Permission denied），请确认本机已配置免密公钥或填写正确的私钥路径'
  }
  if (/remote port forwarding failed/i.test(joined)) {
    return '远端端口转发失败：服务器目标端口可能被占用，或 0.0.0.0 绑定未开启 GatewayPorts yes'
  }
  if (/Could not resolve hostname|Name or service not known/i.test(joined)) {
    return '无法解析服务器主机名，请检查 SSH 目标或 ~/.ssh/config'
  }
  if (/Connection timed out|Operation timed out|Connection refused/i.test(joined)) {
    return '无法连接到服务器 SSH 端口，请检查 IP、SSH 端口与防火墙安全组'
  }
  return stderrLines.at(-1) || `SSH 隧道已退出（code=${exitCode ?? 'unknown'}）`
}
