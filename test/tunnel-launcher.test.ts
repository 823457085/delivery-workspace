import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { tunnelPlan, verifyClient } from '../scripts/tunnel.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery-tunnel-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'password'), 'private-access-password');
  fs.writeFileSync(path.join(root, 'token'), 'private-server-token');
  fs.writeFileSync(path.join(root, '.env.tunnel'), 'TUNNEL_ENDPOINT=https://connect.example.com\nTUNNEL_NAME=delivery\nTUNNEL_USERNAME=user\nTUNNEL_ACCESS_BASIC_USERNAME=visitor\nTUNNEL_ACCESS_BASIC_PASSWORD_FILE=password\n');
  return root;
}

test('project config builds independent access flags without exposing credential contents', t => {
  const root = fixture(t);
  const plan = tunnelPlan(root, {});
  assert.equal(plan.target, 'http://127.0.0.1:5199');
  assert.equal(plan.retryIntervalMs, 30_000);
  assert.equal(plan.retryIntervalMs, 30_000);
  assert.deepEqual(plan.args.slice(-4), ['--access-basic-username', 'visitor', '--access-basic-password-file', path.join(root, 'password')]);
  assert(!plan.args.join(' ').includes('private-access-password'));
  assert(!plan.args.includes('--token-file'));
  const bearer = tunnelPlan(root, { TUNNEL_USERNAME: '', TUNNEL_TOKEN_FILE: 'token', TUNNEL_ACCESS_BASIC_USERNAME: '', TUNNEL_ACCESS_BASIC_PASSWORD_FILE: '', TUNNEL_ACCESS_BEARER_TOKEN_FILE: 'password' });
  assert(bearer.args.includes('--token-file'));
  assert(bearer.args.includes('--access-bearer-token-file'));
  assert(!Object.keys(bearer.env).some(key => key.startsWith('TUNNEL_')));
});

test('rejects incomplete authentication, invalid targets and invalid retry intervals', t => {
  const root = fixture(t);
  for (const overrides of [
    { TUNNEL_ENDPOINT: 'http://example.com' },
    { TUNNEL_TARGET: 'http://example.com:5199' },
    { TUNNEL_TARGET: 'http://127.0.0.1:5199/path' },
    { TUNNEL_NAME: 'BAD_NAME' },
    { TUNNEL_RETRY_INTERVAL_MS: '0' },
    { TUNNEL_RETRY_INTERVAL_MS: '100ms' },
    { TUNNEL_RETRY_INTERVAL_MS: '2147483648' },
    { TUNNEL_ACCESS_BASIC_PASSWORD_FILE: '' },
    { TUNNEL_ACCESS_BASIC_USERNAME: '', TUNNEL_ACCESS_BASIC_PASSWORD_FILE: '' },
    { TUNNEL_RETRY_INTERVAL_MS: '0' },
    { TUNNEL_RETRY_INTERVAL_MS: 'invalid' },
    { TUNNEL_RETRY_INTERVAL_MS: '2147483648' },
  ]) assert.throws(() => tunnelPlan(root, overrides));
});

test('detects old clients before any connection', t => {
  const root = fixture(t);
  const bin = path.join(root, 'old-client');
  fs.writeFileSync(bin, '#!/bin/sh\nprintf "old client help"\n', { mode: 0o700 });
  assert.throws(() => verifyClient({ ...tunnelPlan(root, {}), bin }), /版本过旧/);
});

const help = '--access-basic-username --access-basic-password-file --access-bearer-token-file';

async function waitFor(label: string, ready: () => boolean, timeout = 6000) {
  const deadline = Date.now() + timeout;
  while (!ready()) {
    assert.ok(Date.now() < deadline, `timed out waiting for ${label}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

function startLauncher(t: TestContext, root: string, target: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  const module = pathToFileURL(path.resolve('scripts/tunnel.mjs')).href;
  const code = `import {runTunnel} from ${JSON.stringify(module)};
    await runTunnel(${JSON.stringify(root)}, ${JSON.stringify(args)})
      .catch(e => {console.error(e.message); process.exitCode = 1;});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    env: { PATH: process.env.PATH, TUNNEL_TARGET: target, TUNNEL_CLIENT_BIN: path.join(root, 'fake-client'), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let output = '';
  let exit: number | null | undefined;
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  child.on('close', code => { exit = code; });
  // Isolate and reap this fixture's whole process group even when an assertion fails.
  t.after(() => {
    if (child.pid) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      }
    }
  });
  return {
    child,
    get output() { return output; },
    async finished(timeout = 6000) {
      await waitFor('launcher exit', () => exit !== undefined, timeout);
      return exit;
    },
  };
}

function writeClient(root: string, body: string) {
  fs.writeFileSync(path.join(root, 'fake-client'), `#!${process.execPath}
    if (process.argv.includes('--help')) { console.log(${JSON.stringify(help)}); }
    else { ${body} }
  `, { mode: 0o700 });
}

async function ownedApp(root: string) {
  const reservation = http.createServer();
  await new Promise<void>(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const address = reservation.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.writeFileSync(path.join(root, 'scripts/start.mjs'), `
    import http from 'node:http';
    http.createServer((_req, res) => res.end(String(process.pid))).listen(Number(process.env.PORT), '127.0.0.1');
  `);
  return `http://127.0.0.1:${address.port}`;
}

function attemptsClient(root: string, body: string) {
  const filename = path.join(root, 'attempts.jsonl');
  writeClient(root, `
    const fs = require('node:fs');
    fs.appendFileSync(${JSON.stringify(filename)}, JSON.stringify({ pid: process.pid, at: Date.now() }) + '\\n');
    ${body}
  `);
  return (): {pid: number; at: number}[] => fs.existsSync(filename)
    ? fs.readFileSync(filename, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
    : [];
}

async function healthyPid(target: string) {
  const response = await fetch(target + '/api/health', { signal: AbortSignal.timeout(1000) });
  assert.equal(response.status, 200);
  const pid = Number(await response.text());
  assert.ok(Number.isSafeInteger(pid) && pid > 0);
  return pid;
}

test('检查和启动保护不连接远端，断线重连与退出均保留已有工作台', async t => {
  const root = fixture(t);
  const server = http.createServer((_req, res) => res.end('ok'));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const target = `http://127.0.0.1:${(server.address() as any).port}`;
  const marker = path.join(root, 'invoked');
  const attempts = attemptsClient(root, `
    if (!fs.existsSync(${JSON.stringify(marker)})) {
      fs.writeFileSync(${JSON.stringify(marker)}, JSON.stringify({
        args: process.argv.slice(2), cwd: process.cwd(), leak: process.env.TUNNEL_ACCESS_BASIC_PASSWORD_FILE
      }));
      process.exit(7);
    }
    setInterval(() => {}, 60_000);
  `);
  const check = startLauncher(t, root, target, ['--check']);
  assert.equal(await check.finished(), 0, check.output);
  const duplicate = startLauncher(t, root, target, ['--start']);
  assert.equal(await duplicate.finished(), 1, duplicate.output);
  assert.match(duplicate.output, /已运行/);
  assert.equal(attempts().length, 0);

  const launcher = startLauncher(t, root, target, [], { TUNNEL_RETRY_INTERVAL_MS: '150' });
  await waitFor('reconnected client', () => attempts().length >= 2);
  const [first, second] = attempts();
  assert.ok(second.at - first.at >= 150, 'client must wait for the retry interval');
  const invocation = JSON.parse(fs.readFileSync(marker, 'utf8'));
  assert.equal(invocation.cwd, fs.realpathSync(path.join(root, '.local/tunnel/runtime')));
  assert.equal(invocation.leak, undefined);
  assert.ok(!launcher.output.includes('private-access-password'));
  launcher.child.kill('SIGINT');
  await launcher.finished();
  assert.throws(() => process.kill(second.pid, 0), { code: 'ESRCH' });
  assert.equal(await (await fetch(target + '/api/health')).text(), 'ok');
});

test('start:tunnel 远端连续掉线期间同一本地进程保持健康，并可中断退避', async t => {
  const root = fixture(t);
  const target = await ownedApp(root);
  const attempts = attemptsClient(root, `
    process.on('SIGUSR1', () => process.exit(0));
    process.on('SIGUSR2', () => process.exit(7));
    setInterval(() => {}, 60_000);
  `);
  const launcher = startLauncher(t, root, target, ['--start'], { TUNNEL_RETRY_INTERVAL_MS: '800' });
  await waitFor('first client', () => attempts().length === 1);
  const appPid = await healthyPid(target);
  const [first] = attempts();
  process.kill(first.pid, 'SIGUSR1');
  await waitFor('first client exit', () => !pidAlive(first.pid));
  assert.equal(await healthyPid(target), appPid);
  await waitFor('second client', () => attempts().length === 2);
  const second = attempts()[1];
  assert.equal(await healthyPid(target), appPid);
  process.kill(second.pid, 'SIGUSR2');
  await waitFor('second client exit', () => !pidAlive(second.pid));
  assert.equal(await healthyPid(target), appPid);
  launcher.child.kill('SIGINT');
  await launcher.finished();
  assert.equal(attempts().length, 2);
  assert.equal(pidAlive(appPid), false, 'explicit stop must stop the owned app');
});

function pidAlive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false;
    throw error;
  }
}

test('工作台自身退出会取消长时间的重连等待', async t => {
  const root = fixture(t);
  const target = await ownedApp(root);
  const attempts = attemptsClient(root, 'process.exit(7);');
  const launcher = startLauncher(t, root, target, ['--start'], { TUNNEL_RETRY_INTERVAL_MS: '30000' });
  await waitFor('disconnected client', () => attempts().length > 0 && !pidAlive(attempts()[0].pid));
  const appPid = await healthyPid(target);
  process.kill(appPid, 'SIGTERM');
  assert.notEqual(await launcher.finished(), 0);
  assert.equal(attempts().length, 1);
  assert.equal(pidAlive(appPid), false);
});

test('bridge mode owns authentication once; stripped-header clients no longer reject authenticated visitors', async t => {
  const root = fixture(t);
  const received: http.IncomingHttpHeaders[] = [];
  const server = http.createServer((req,res) => { if(req.url !== '/api/health') received.push(req.headers); res.end('ok'); });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const target=`http://127.0.0.1:${(server.address() as any).port}`;
  const bin=path.join(root,'fake-client');
  fs.writeFileSync(bin,`#!${process.execPath}
const fs=require('node:fs');
if(process.argv.includes('--help'))console.log('--access-basic-username --access-basic-password-file --access-bearer-token-file');
else (async()=>{
 const args=process.argv.slice(2), target=args[args.indexOf('--target')+1];
 const stripped=args.includes('--access-basic-password-file');
 const auth='Basic '+Buffer.from('visitor:private-access-password').toString('base64');
 const statuses=[];
 for(const authorization of [undefined, 'Basic wrong', auth]) {
  const headers={Origin:'https://delivery.example.test','Sec-Fetch-Site':'same-origin','Content-Type':'application/json','X-Delivery-Confirmed':'yes'};
  if(authorization&&!stripped)headers.Authorization=authorization;
  const r=await fetch(target+'/api/custom-plugins/demo/call',{method:'POST',headers,body:'{}'});
  statuses.push({status:r.status,challenge:r.headers.get('www-authenticate')});await r.text();
 }
 fs.writeFileSync(${JSON.stringify(path.join(root,'result'))},JSON.stringify({stripped,statuses}));
 process.exit(0);
})().catch(()=>process.exit(1));`,{mode:0o700});
  const launcher = startLauncher(t, root, target, [], { TUNNEL_PUBLIC_ORIGIN: 'https://delivery.example.test' });
  await waitFor('bridge authentication requests', () => fs.existsSync(path.join(root, 'result')));
  launcher.child.kill('SIGINT');
  await launcher.finished();
  const result=JSON.parse(fs.readFileSync(path.join(root,'result'),'utf8'));
  assert.equal(result.stripped,false);
  assert.deepEqual(result.statuses.map((x:any)=>x.status),[401,401,200]);
  assert.match(result.statuses[0].challenge,/Basic realm=/);
  assert.equal(received.length,1);
  assert.equal(received[0].authorization,undefined);
  assert.equal(received[0].origin,target);
  assert.equal(received[0]['x-delivery-confirmed'],'yes');
});

test('一键重启只更换后端进程，同一个隧道进程等待工作台恢复', async t => {
  const root = fixture(t);
  const reservation = http.createServer();
  await new Promise<void>(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const address = reservation.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const target = `http://127.0.0.1:${address.port}`;
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.mkdirSync(path.join(root, 'dist'));
  fs.writeFileSync(path.join(root, 'dist/index.html'), '');
  for (const script of ['start.mjs', 'runtime-requirements.mjs']) {
    fs.copyFileSync(path.resolve('scripts', script), path.join(root, 'scripts', script));
  }
  fs.mkdirSync(path.join(root, 'server/plugins'), { recursive: true });
  fs.writeFileSync(path.join(root, 'server/plugins/bootstrap.mjs'), '');
  fs.mkdirSync(path.join(root, 'node_modules/tsx'), { recursive: true });
  fs.writeFileSync(path.join(root, 'node_modules/tsx/package.json'), '{"main":"index.js"}');
  fs.writeFileSync(path.join(root, 'node_modules/tsx/index.js'), '');
  fs.writeFileSync(path.join(root, 'server/index.ts'), `
    import http from 'node:http';
    if (!process.connected || process.env.DELIVERY_WORKSPACE_LAUNCHER !== '1') process.exit(2);
    http.createServer((req, res) => {
      res.end(String(process.pid));
      if (req.url === '/restart') setTimeout(() => process.exit(75), 40);
    }).listen(Number(process.env.PORT), '127.0.0.1');
  `);
  const fakeClient = path.join(root, 'fake-client');
  fs.writeFileSync(fakeClient, `#!${process.execPath}
    if (process.argv.includes('--help')) {
      console.log('--access-basic-username --access-basic-password-file --access-bearer-token-file');
    } else {
      (async () => {
        const assert = require('node:assert/strict');
        const args = process.argv.slice(2);
        const target = args[args.indexOf('--target') + 1];
        const readPid = async route => Number(await (await fetch(target + route, {signal: AbortSignal.timeout(500)})).text());
        const original = await readPid('/restart');
        assert.ok(original > 0);
        for (let i = 0; i < 100; i++) {
          await new Promise(resolve => setTimeout(resolve, 30));
          const next = await readPid('/api/health').catch(() => 0);
          if (next > 0 && next !== original) {
            console.log('same tunnel observed a new backend');
            return;
          }
        }
        throw new Error('backend did not restart');
      })().catch(error => { console.error(error.message); process.exitCode = 1; });
    }`, { mode: 0o700 });
  const launcher = startLauncher(t, root, target, ['--start']);
  await waitFor('backend restart', () => launcher.output.includes('same tunnel observed a new backend'));
  launcher.child.kill('SIGINT');
  await launcher.finished();
});
