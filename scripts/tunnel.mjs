/** Project-level tunnel launcher. Does not modify the Vue app or API handlers. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { startTunnelOriginBridge } from './tunnel-origin-bridge.mjs';

export function tunnelPlan(root, env = process.env) {
  const configFile = path.resolve(root, env.DELIVERY_TUNNEL_CONFIG || '.env.tunnel');
  const config = { ...(fs.existsSync(configFile) ? parseEnv(fs.readFileSync(configFile, 'utf8')) : {}), ...env };
  const required = key => {
    if (!config[key]?.trim()) throw new Error(`请在 .env.tunnel 配置 ${key}`);
    return config[key].trim();
  };
  const file = key => {
    const value = path.resolve(root, required(key));
    fs.accessSync(value, fs.constants.R_OK);
    if (!fs.statSync(value).isFile()) throw new Error(`${key} 必须指向文件`);
    return value;
  };
  const server = required('TUNNEL_ENDPOINT');
  const retryIntervalMs = Number(config.TUNNEL_RETRY_INTERVAL_MS ?? 30_000);
  if (!Number.isInteger(retryIntervalMs) || retryIntervalMs < 1 || retryIntervalMs > 2_147_483_647) {
    throw new Error('TUNNEL_RETRY_INTERVAL_MS 必须是 1 到 2147483647 之间的整数（毫秒）');
  }
  const target = config.TUNNEL_TARGET || 'http://127.0.0.1:5199';
  const endpoint = new URL(server), local = new URL(target);
  if (!['https:', 'wss:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error('TUNNEL_ENDPOINT 必须是不含凭据的 HTTPS/WSS 地址');
  if (local.pathname !== '/' || local.search || local.hash || !['http:', 'https:'].includes(local.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(local.hostname) || local.username || local.password) throw new Error('TUNNEL_TARGET 必须指向本机 HTTP(S) 服务');
  const publicOrigin = config.TUNNEL_PUBLIC_ORIGIN?.trim();
  if (publicOrigin) {
    const parsed = new URL(publicOrigin);
    if (parsed.protocol !== 'https:' || parsed.origin !== publicOrigin) throw new Error('TUNNEL_PUBLIC_ORIGIN 必须是精确的 HTTPS 源站');
  }
  const name = required('TUNNEL_NAME');
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) throw new Error('TUNNEL_NAME 不是合法子域名');
  const args = ['--server', server, '--target', target, '--name', name];
  if (config.TUNNEL_USERNAME) {
    args.push('--username', config.TUNNEL_USERNAME);
    if (config.TUNNEL_PASSWORD_FILE) args.push('--password-file', file('TUNNEL_PASSWORD_FILE'));
  } else {
    if (config.TUNNEL_PASSWORD_FILE) throw new Error('TUNNEL_PASSWORD_FILE 需要 TUNNEL_USERNAME');
    args.push('--token-file', file('TUNNEL_TOKEN_FILE'));
  }
  if (config.TUNNEL_ACCESS_BASIC_USERNAME || config.TUNNEL_ACCESS_BASIC_PASSWORD_FILE) {
    args.push('--access-basic-username', required('TUNNEL_ACCESS_BASIC_USERNAME'), '--access-basic-password-file', file('TUNNEL_ACCESS_BASIC_PASSWORD_FILE'));
  }
  if (config.TUNNEL_ACCESS_BEARER_TOKEN_FILE) args.push('--access-bearer-token-file', file('TUNNEL_ACCESS_BEARER_TOKEN_FILE'));
  if (!config.TUNNEL_ACCESS_BASIC_USERNAME && !config.TUNNEL_ACCESS_BEARER_TOKEN_FILE) throw new Error('请配置 Basic 或 Bearer 访问认证后再公开工作台');
  for (const [key, flag] of [['TUNNEL_CA_CERT', '--ca-cert'], ['TUNNEL_LOCAL_CA_CERT', '--local-ca-cert']]) {
    if (config[key]) args.push(flag, file(key));
  }
  const configuredBin = config.TUNNEL_CLIENT_BIN;
  const bundledBin = path.join(root, '.local/tunnel/tunnel-client');
  const bin = configuredBin ? (configuredBin.includes('/') ? path.resolve(root, configuredBin) : configuredBin)
    : fs.existsSync(bundledBin) ? bundledBin : 'tunnel-client';
  // The Rust client loads .env automatically. Run in an isolated directory and remove
  // inherited tunnel options so only the validated arguments control this connection.
  const childEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('TUNNEL_')));
  return { root, bin, args, target, name, publicOrigin, retryIntervalMs, env: childEnv, cwd: path.join(root, '.local/tunnel/runtime') };
}

export function verifyClient(plan) {
  const result = spawnSync(plan.bin, ['--help'], { env: plan.env, encoding: 'utf8', timeout: 10_000 });
  if (result.error || result.status !== 0) throw new Error('无法运行 tunnel-client；请配置 TUNNEL_CLIENT_BIN 或安装到 .local/tunnel/tunnel-client');
  for (const flag of ['--access-basic-username', '--access-basic-password-file', '--access-bearer-token-file']) {
    if (!result.stdout.includes(flag)) throw new Error('tunnel-client 版本过旧，请使用包含 Basic/Bearer 访问认证的新版本');
  }
}

async function isReady(target) {
  try {
    const response = await fetch(new URL('/api/health', target), { signal: AbortSignal.timeout(1500), redirect: 'error' });
    const ok = response.ok;
    await response.body?.cancel();
    return ok;
  } catch { return false; }
}

export async function runTunnel(root, argv = process.argv.slice(2)) {
  if (argv.includes('--help')) {
    console.log('pnpm tunnel [--check]：为已运行的工作台启动隧道\npnpm start:tunnel：启动工作台后建立隧道\n配置：.env.tunnel；示例：tunnel.env.example');
    return;
  }
  if (argv.some(arg => !['--check', '--start'].includes(arg))) throw new Error('只支持 --check、--start 或 --help');
  const plan = tunnelPlan(root);
  verifyClient(plan);
  if (argv.includes('--check')) {
    console.log(`客户端和配置检查通过；本地服务${await isReady(plan.target) ? '可用' : '尚未就绪'}。未连接公网。`);
    return;
  }
  fs.mkdirSync(plan.cwd, { recursive: true, mode: 0o700 });
  let app, tunnel, bridge;
  const shutdown = new AbortController();
  const { signal } = shutdown;
  let localFailure;
  const stop = () => {
    if (signal.aborted) return;
    shutdown.abort();
    tunnel?.kill('SIGTERM');
    app?.kill('SIGTERM');
  };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try {
    if (argv.includes('--start')) {
      const alreadyRunning = await isReady(plan.target);
      if (signal.aborted) return;
      if (alreadyRunning) throw new Error('本地工作台已运行，请使用 pnpm tunnel；不会重启已有进程');
      app = spawn(process.execPath, ['scripts/start.mjs'], { cwd: root, env: { ...process.env, PORT: new URL(plan.target).port || (new URL(plan.target).protocol === 'https:' ? '443' : '80') }, stdio: ['ignore', 'inherit', 'inherit'] });
      let ready = false;
      app.once('error', error => {
        if (signal.aborted) return;
        localFailure = new Error(`本地工作台启动失败：${error.message}`);
        stop();
      });
      app.once('close', (code, reason) => {
        if (signal.aborted) return;
        if (!ready || code !== 0) localFailure = new Error(`本地工作台已退出（${reason ?? code}）`);
        stop();
      });
      const deadline = Date.now() + 60_000;
      while (!signal.aborted) {
        ready = await isReady(plan.target);
        if (ready) break;
        if (Date.now() >= deadline) throw new Error('本地工作台启动超时');
        await delay(250, undefined, { signal });
      }
    } else if (!await isReady(plan.target)) throw new Error('工作台尚未就绪，请先 pnpm start，或使用 pnpm start:tunnel');
    signal.throwIfAborted();
    console.log(`正在为本地工作台建立隧道：${plan.name}。退出仅停止本命令创建的进程。`);
    const args = [...plan.args];
    if (plan.publicOrigin) {
      const flag = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
      const secret = name => { const file = flag(name); return file ? fs.readFileSync(file, 'utf8').trim() : undefined; };
      const password = secret('--access-basic-password-file');
      bridge = await startTunnelOriginBridge({ target: plan.target, publicOrigin: plan.publicOrigin,
        basic: password ? Buffer.from(`${flag('--access-basic-username')}:${password}`).toString('base64') : undefined,
        bearer: secret('--access-bearer-token-file'),
        ca: flag('--local-ca-cert') ? fs.readFileSync(flag('--local-ca-cert')) : undefined });
      args[args.indexOf('--target') + 1] = bridge.target;
      // The client strips Authorization after its access gate. In bridge mode,
      // authenticate once at the bridge so credentials reach that gate intact.
      for (const option of ['--access-basic-username', '--access-basic-password-file', '--access-bearer-token-file']) {
        const index = args.indexOf(option);
        if (index >= 0) args.splice(index, 2);
      }
    }
    while (!signal.aborted) {
      tunnel = spawn(plan.bin, args, { cwd: plan.cwd, env: plan.env, stdio: 'inherit' });
      const reason = await new Promise(resolve => {
        let startError;
        tunnel.once('error', error => { startError = error; });
        tunnel.once('close', (code, exitSignal) => resolve(startError?.message ?? exitSignal ?? `退出码 ${code}`));
      });
      tunnel = undefined;
      if (signal.aborted) break;
      console.warn(`远端隧道已断开（${reason}），${plan.retryIntervalMs / 1000} 秒后重试。本地工作台继续运行。`);
      await delay(plan.retryIntervalMs, undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted || error.name !== 'AbortError') throw error;
  } finally {
    stop();
    bridge?.close();
    process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
  }
  if (localFailure) throw localFailure;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  runTunnel(root).catch(error => { console.error(error.message); process.exitCode = 1; });
}
