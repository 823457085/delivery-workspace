import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import type { AgentRun } from '../shared/agent-runtime.js';

const exec = promisify(execFile);
const git = async (directory: string, ...args: string[]) => (await exec('git', [
  '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', '-C', directory, ...args,
])).stdout.trim();

async function project(root: string, name: string, base: string) {
  const directory = path.join(root, name);
  await fs.mkdir(directory);
  await git(directory, 'init', '-b', 'main');
  await git(directory, 'config', 'user.name', 'Test');
  await git(directory, 'config', 'user.email', 'test@example.test');
  await git(directory, 'commit', '--allow-empty', '-m', 'main');
  await git(directory, 'switch', '-c', base);
  await fs.writeFile(path.join(directory, 'base.txt'), base);
  await git(directory, 'add', 'base.txt');
  await git(directory, 'commit', '-m', base);
  await git(directory, 'switch', 'main');
  return directory;
}

async function fixture(t: TestContext) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'conversation-workspace-send-')));
  const home = path.join(root, 'home');
  const data = path.join(root, 'data');
  const cursor = path.join(root, 'fake-cursor');
  await fs.mkdir(home);
  await fs.writeFile(cursor, `#!${process.execPath}
const fs = require('node:fs');
const crypto = require('node:crypto');
const args = process.argv.slice(2);
if (args[0] === '--version') return console.log('test 1.0');
if (args[0] === 'status') return console.log('{"isAuthenticated":true}');
if (args[0] === '--list-models') return console.log('auto');
const objective = args.at(-1);
const resume = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : '';
const mode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'agent';
fs.appendFileSync(${JSON.stringify(path.join(root, 'launches.jsonl'))}, JSON.stringify({ cwd: process.cwd(), objective, resume, mode }) + '\\n');
if (objective.includes('retry fixture') && !fs.existsSync('retry-marker.txt')) {
  fs.writeFileSync('retry-marker.txt', 'keep through retry');
  console.log(JSON.stringify({type:'system', session_id:crypto.randomUUID()}));
  process.exitCode = 1;
  return;
}
const session = resume || crypto.randomUUID();
const finish = () => console.log(JSON.stringify({type:'result', result:'ok', session_id:session}));
if (objective.startsWith('hold until checkout removed')) {
  console.log(JSON.stringify({type:'system', session_id:session}));
  fs.writeFileSync(${JSON.stringify(path.join(root, 'holding'))}, 'ready');
  const timer = setInterval(() => {
    if (fs.existsSync(${JSON.stringify(path.join(root, 'release'))})) { clearInterval(timer); finish(); }
  }, 20);
} else finish();
`, { mode: 0o700 });

  const reservation = net.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = (reservation.address() as net.AddressInfo).port;
  await new Promise<void>((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: path.join(home, '.codex'),
      DELIVERY_DATA_DIR: data, DELIVERY_CURSOR_BIN: cursor, DELIVERY_DIST_DIR: path.join(root, 'dist'),
      DELIVERY_WORKSPACE_SUPERVISOR: 'systemd', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
      try { await exited; } finally { clearTimeout(timer); }
    }
    await fs.rm(root, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${port}`;
  const api = '/api/agent-runtimes';
  async function waitFor<T>(query: () => Promise<T | undefined>) {
    for (let i = 0; i < 160; i++) {
      assert.equal(child.exitCode, null, logs);
      const result = await query();
      if (result !== undefined) return result;
      await delay(50);
    }
    throw new Error(`隔离服务未达到预期状态\n${logs}`);
  }
  await waitFor(async () => (await fetch(origin + '/api/health').catch(() => undefined))?.ok || undefined);
  async function post<T>(url: string, input: object, statuses = [202]): Promise<T> {
    const response = await fetch(origin + url, { method: 'POST',
      headers: { Origin: origin, 'X-Delivery-Confirmed': 'yes', 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    const output = await response.json();
    assert.ok(statuses.includes(response.status), `HTTP ${response.status} ${JSON.stringify(output)}`);
    return output as T;
  }
  async function settled(run: AgentRun, status: AgentRun['status'] = 'completed') {
    const result = await waitFor(async () => {
      const snapshot = await (await fetch(origin + api + '?status=0')).json() as { runs: AgentRun[] };
      const current = snapshot.runs.find(item => item.id === run.id);
      return current && !['queued', 'running'].includes(current.status) ? current : undefined;
    });
    assert.equal(result.status, status, result.error);
    return result;
  }
  let revision = 0;
  async function saveWorkspace(workspace: { id?: string; name: string; projectPaths: string[]; projectBranches?: Record<string, string[]> }) {
    const state = await post<{ revision: number; workspaces: { id: string; name: string }[] }>('/api/conversation-workspaces',
      { action: 'save', revision, workspace }, [200]);
    revision = state.revision;
    return state.workspaces.find(item => item.name === workspace.name)!.id;
  }
  const send = (workspacePath: string, objective: string, workspaceId?: string, mode: AgentRun['mode'] = 'ask') =>
    post<AgentRun>(api + '/runs', { provider: 'cursor', mode, accessMode: 'workspace', model: '', workspaceId, objective, workspacePath });
  return { root, data, api, post, settled, saveWorkspace, send, waitFor };
}

test('HTTP 只读会话无需 worktree，写入时隔离并复用，部分创建失败后撤销', { timeout: 60_000 }, async t => {
  const { root, data, api, post, settled, saveWorkspace, send } = await fixture(t);
  const primary = await project(root, 'project one', 'prod');
  const related = await project(root, 'project two', 'release');
  const group = { name: '多项目', projectPaths: [primary, related],
    projectBranches: { [primary]: ['prod', 'main'], [related]: ['release'] } };
  const workspaceId = await saveWorkspace(group);
  const prodSha = await git(primary, 'rev-parse', 'prod');
  const releaseSha = await git(related, 'rev-parse', 'release');
  const common = await git(primary, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const oldPath = path.join(data, 'conversation-branch-workspaces', createHash('sha256').update(`${common}\0prod`).digest('hex'));
  await fs.mkdir(path.dirname(oldPath), { recursive: true });
  await git(primary, 'worktree', 'add', oldPath, 'prod');
  await git(oldPath, 'switch', '-c', 'feature/old');
  await git(oldPath, 'commit', '--allow-empty', '-m', 'preserve old feature');
  const oldHead = await git(oldPath, 'rev-parse', 'HEAD');
  await fs.writeFile(path.join(oldPath, 'keep.txt'), 'untouched');

  const registrations = () => Promise.all([primary, related].map(async directory => ({
    worktrees: await git(directory, 'worktree', 'list', '--porcelain'),
    refs: await git(directory, 'for-each-ref', '--format=%(refname):%(objectname)', 'refs/heads'),
  })));
  const beforeReads = await registrations();
  const [question, plan] = await Promise.all([
    send(primary, 'inspect branches', workspaceId),
    send(primary, 'plan changes', workspaceId, 'plan'),
  ]);
  await Promise.all([settled(question), settled(plan)]);
  const followUp = await post<AgentRun>(`${api}/runs/${question.id}/resume`, { objective: 'inspect another file' });
  await settled(followUp);
  assert.notEqual(question.conversationId, plan.conversationId);
  assert.equal(question.workspacePath, primary);
  assert.equal(followUp.conversationId, question.conversationId);
  assert.deepEqual(await registrations(), beforeReads);

  const [first, second] = await Promise.all([
    post<AgentRun>(`${api}/runs/${followUp.id}/resume`, { objective: 'apply changes', mode: 'agent', accessMode: 'workspace' }),
    send(primary, 'retry fixture', workspaceId, 'agent'),
  ]);
  await Promise.all([settled(first), settled(second, 'failed')]);
  assert.equal(first.conversationId, question.conversationId);
  assert.notEqual(first.conversationId, second.conversationId);
  assert.notEqual(first.branch, second.branch);
  assert.notEqual(first.workspacePath, second.workspacePath);
  for (const run of [first, second]) {
    assert.equal(run.baseBranch, 'prod');
    assert.equal(run.headSha, prodSha);
    assert.equal(run.isolatedWorkspace, true);
    assert.deepEqual(run.conversationProjectBindings?.map(binding => binding.baseBranch), ['prod', 'main', 'release']);
    assert.deepEqual(run.conversationProjectBindings?.map(binding => binding.baseCommit),
      [prodSha, await git(primary, 'rev-parse', 'main'), releaseSha]);
    for (const binding of run.conversationProjectBindings!) {
      assert.equal(await git(binding.workspacePath, 'rev-parse', 'HEAD'), binding.baseCommit);
      assert.equal(await git(binding.workspacePath, 'branch', '--show-current'), binding.branch);
      assert.ok((await git(binding.sourcePath, 'worktree', 'list', '--porcelain'))
        .includes(`worktree ${binding.workspacePath}\nHEAD ${binding.baseCommit}\nbranch refs/heads/${binding.branch}`));
    }
  }
  assert.equal(await git(oldPath, 'rev-parse', 'HEAD'), oldHead);
  assert.equal(await git(oldPath, 'branch', '--show-current'), 'feature/old');
  assert.equal(await fs.readFile(path.join(oldPath, 'keep.txt'), 'utf8'), 'untouched');
  assert.equal(await git(primary, 'rev-parse', 'prod'), prodSha);
  assert.equal(await git(primary, 'branch', '--show-current'), 'main');

  // Project settings can change without rebasing existing sessions. A new commit can advance the session branch itself.
  await saveWorkspace({ ...group, id: workspaceId, projectBranches: { [primary]: ['main'], [related]: ['release'] } });
  await git(first.workspacePath, 'commit', '--allow-empty', '-m', 'advance session');
  const nextHead = await git(first.workspacePath, 'rev-parse', 'HEAD');
  const resumed = await post<AgentRun>(`${api}/runs/${first.id}/resume`, { objective: 'continue fixture' });
  assert.equal(resumed.conversationId, first.conversationId);
  assert.equal(resumed.workspacePath, first.workspacePath);
  assert.equal(resumed.headSha, nextHead);
  assert.deepEqual(resumed.conversationProjectBindings, first.conversationProjectBindings);
  await settled(resumed);
  const retried = await post<AgentRun>(`${api}/runs/${second.id}/retry`, {});
  assert.equal(retried.conversationId, second.conversationId);
  assert.equal(retried.workspacePath, second.workspacePath);
  assert.deepEqual(retried.conversationProjectBindings, second.conversationProjectBindings);
  await settled(retried);
  const saved = JSON.parse(await fs.readFile(path.join(data, 'agent-runtimes', 'agent-runs.json'), 'utf8')) as AgentRun[];
  assert.deepEqual(saved.find(run => run.id === resumed.id)?.conversationProjectBindings, first.conversationProjectBindings);
  assert.deepEqual(saved.find(run => run.id === retried.id)?.conversationProjectBindings, second.conversationProjectBindings);
  assert.equal(await fs.readFile(path.join(retried.workspacePath, 'retry-marker.txt'), 'utf8'), 'keep through retry');

  const existingTrees = await registrations();
  const readChanges = await settled(await post<AgentRun>(`${api}/runs/${resumed.id}/resume`, { objective: 'inspect my changes', mode: 'ask' }));
  const editAgain = await settled(await post<AgentRun>(`${api}/runs/${readChanges.id}/resume`, { objective: 'edit again', mode: 'agent' }));
  for (const run of [readChanges, editAgain]) {
    assert.equal(run.workspacePath, first.workspacePath);
    assert.equal(run.headSha, nextHead);
  }
  assert.deepEqual(await registrations(), existingTrees);

  const launchFile = path.join(root, 'launches.jsonl');
  const launches = (await fs.readFile(launchFile, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  for (const [text, mode] of [['inspect branches', 'ask'], ['plan changes', 'plan']]) {
    const read = launches.find(launch => launch.objective.startsWith(text));
    assert.equal(read?.mode, mode);
    assert.equal(read.cwd, primary);
    assert.ok(read.objective.includes(prodSha) && read.objective.includes(releaseSha));
  }
  assert.ok(launches.some(launch => launch.objective.startsWith('apply changes')
    && launch.mode === 'agent' && launch.cwd === first.workspacePath && !launch.resume));
  assert.deepEqual(launches.filter(launch => launch.objective.startsWith('continue fixture')).map(launch => launch.cwd), [first.workspacePath]);
  assert.ok(launches.some(launch => launch.objective.startsWith('continue fixture') && launch.resume));
  assert.deepEqual(launches.filter(launch => launch.objective.startsWith('retry fixture')).map(launch => launch.cwd),
    [second.workspacePath, second.workspacePath]);

  await git(first.workspacePath, 'switch', '-c', 'feature/external-change');
  const conflict = await post<{ message: string }>(`${api}/runs/${editAgain.id}/resume`, { objective: 'must not dispatch' }, [409]);
  assert.ok(conflict.message.includes(first.workspacePath));
  assert.equal(await git(first.workspacePath, 'rev-parse', 'HEAD'), nextHead);
  assert.equal(await git(first.workspacePath, 'branch', '--show-current'), 'feature/external-change');
  assert.equal((await fs.readFile(launchFile, 'utf8')).trim().split('\n').length, launches.length);

  const direct = await send(primary, 'use original directory');
  assert.equal(direct.workspacePath, primary);
  assert.equal(direct.branch, 'main');
  await settled(direct);
  const nested = path.join(primary, 'src');
  await fs.mkdir(nested);
  const beforeDirectRead = await registrations();
  const branchRead = await settled(await post<AgentRun>(api + '/runs', { provider: 'cursor', model: '', mode: 'ask',
    workspacePath: nested, branch: 'prod', isolateWorkspace: true, objective: 'read selected revision' }));
  assert.equal(branchRead.workspacePath, primary);
  assert.equal(branchRead.conversationProjectBindings?.[0].baseCommit, prodSha);
  assert.deepEqual(await registrations(), beforeDirectRead);
  const branchWrite = await settled(await post<AgentRun>(`${api}/runs/${branchRead.id}/resume`, { objective: 'develop selected revision', mode: 'agent' }));
  assert.notEqual(branchWrite.workspacePath, primary);
  assert.equal(branchWrite.headSha, prodSha);
  const noDefaultId = await saveWorkspace({ name: '不选分支', projectPaths: [primary] });
  assert.equal((await settled(await send(primary, 'group use original directory', noDefaultId))).workspacePath, primary);

  const broken = await project(root, 'failed checkout', 'prod');
  await git(broken, 'switch', 'prod');
  await fs.writeFile(path.join(broken, '.gitattributes'), 'base.txt filter=fail-checkout\n');
  await git(broken, 'add', '.gitattributes');
  await git(broken, 'commit', '-m', 'set checkout filter');
  await git(broken, 'switch', 'main');
  await git(broken, 'config', 'filter.fail-checkout.smudge', 'false');
  await git(broken, 'config', 'filter.fail-checkout.required', 'true');
  const brokenGroup = await saveWorkspace({ name: '部分失败', projectPaths: [primary, broken],
    projectBranches: { [primary]: ['prod'], [broken]: ['prod'] } });
  const primaryBefore = await git(primary, 'worktree', 'list', '--porcelain');
  const refsBefore = await git(primary, 'branch', '--list');
  const beforeFailureLaunch = await fs.readFile(launchFile, 'utf8');
  // Git versions differ on whether a failed checkout leaves a registered, dirty worktree.
  const failure = await post<{ message: string }>(api + '/runs', {
    provider: 'cursor', mode: 'agent', accessMode: 'workspace', model: '', workspaceId: brokenGroup, objective: 'do not dispatch', workspacePath: primary,
  }, [400, 409]);
  assert.match(failure.message, /worktree 创建失败/);
  assert.equal(await git(primary, 'worktree', 'list', '--porcelain'), primaryBefore);
  assert.equal(await git(primary, 'branch', '--list'), refsBefore);
  assert.equal(await fs.readFile(launchFile, 'utf8'), beforeFailureLaunch);
  assert.equal(await fs.readFile(path.join(oldPath, 'keep.txt'), 'utf8'), 'untouched');
});

test('会话工作树被删除后可继续问答；再修改时恢复原分支最新提交', { timeout: 45_000 }, async t => {
  const { root, api, post, settled, saveWorkspace, send } = await fixture(t);
  const repository = await project(root, 'project', 'prod');
  const workspaceId = await saveWorkspace({ name: '排查', projectPaths: [repository], projectBranches: { [repository]: ['prod'] } });
  const first = await settled(await send(repository, 'preserve this conversation context', workspaceId, 'agent'));
  const checkout = first.workspacePath;
  await fs.writeFile(path.join(checkout, 'evidence.txt'), 'retained on the conversation branch');
  await git(checkout, 'add', 'evidence.txt');
  await git(checkout, 'commit', '-m', 'conversation-specific progress');
  const tip = await git(checkout, 'rev-parse', 'HEAD');
  assert.notEqual(tip, first.headSha);
  await git(repository, 'worktree', 'remove', '--', checkout);

  const read = await settled(await post<AgentRun>(`${api}/runs/${first.id}/resume`, { mode: 'ask', objective: 'discuss earlier progress' }));
  assert.equal(read.conversationId, first.conversationId);
  assert.equal(read.parentRunId, first.id);
  assert.equal(read.mode, 'ask');
  assert.notEqual(read.workspacePath, checkout);
  await assert.rejects(fs.lstat(checkout), { code: 'ENOENT' });
  const readLaunch = (await fs.readFile(path.join(root, 'launches.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line)).at(-1);
  assert.equal(readLaunch.cwd, read.workspacePath);
  assert.equal(readLaunch.mode, 'ask');
  assert.ok(readLaunch.resume === first.sessionId || readLaunch.objective.includes(first.objective), 'reopened conversation needs its previous context');

  const write = await settled(await post<AgentRun>(`${api}/runs/${read.id}/resume`, { mode: 'agent', objective: 'continue in my checkout' }));
  assert.equal(write.workspacePath, checkout);
  assert.equal(write.conversationId, first.conversationId);
  assert.equal(write.branch, first.branch);
  assert.equal(await git(checkout, 'rev-parse', 'HEAD'), tip);
  assert.equal(await fs.readFile(path.join(checkout, 'evidence.txt'), 'utf8'), 'retained on the conversation branch');
  assert.equal(await git(repository, 'branch', '--show-current'), 'main');
  await assert.rejects(fs.lstat(path.join(repository, 'evidence.txt')), { code: 'ENOENT' });

  await git(repository, 'worktree', 'remove', '--', checkout);
  await git(repository, 'branch', '-D', '--', first.branch);
  const refsBefore = await git(repository, 'show-ref', '--heads');
  // The regular composer sends its current mode and access even when the user leaves both untouched.
  const noBranch = await settled(await post<AgentRun>(`${api}/runs/${write.id}/resume`, {
    mode: 'agent', accessMode: 'workspace', objective: 'keep discussing the previous result',
  }));
  assert.equal(noBranch.conversationId, first.conversationId);
  assert.equal(noBranch.mode, 'ask');
  assert.match(noBranch.events.map(event => event.message).join('\n'), /只读/);
  const followUp = await settled(await post<AgentRun>(`${api}/runs/${noBranch.id}/resume`, { mode: 'ask', objective: 'one more question' }));
  assert.equal(followUp.conversationId, first.conversationId);
  await assert.rejects(fs.lstat(checkout), { code: 'ENOENT' });
  assert.equal(await git(repository, 'show-ref', '--heads'), refsBefore);

  await git(repository, 'update-ref', `refs/heads/${first.branch}`, tip);
  await fs.mkdir(checkout);
  await fs.writeFile(path.join(checkout, 'unrelated.txt'), 'external owner');
  const occupiedRead = await settled(await post<AgentRun>(`${api}/runs/${followUp.id}/resume`, { mode: 'ask', objective: 'discuss without using the replacement directory' }));
  assert.notEqual(occupiedRead.workspacePath, checkout);
  const before = await fs.readFile(path.join(root, 'launches.jsonl'), 'utf8');
  await post(`${api}/runs/${occupiedRead.id}/resume`, { mode: 'agent', objective: 'write only to the owned checkout' }, [400, 409]);
  assert.equal(await fs.readFile(path.join(checkout, 'unrelated.txt'), 'utf8'), 'external owner');
  assert.equal(await fs.readFile(path.join(root, 'launches.jsonl'), 'utf8'), before);
  assert.equal(await git(repository, 'rev-parse', first.branch), tip);

  await fs.rm(checkout, { recursive: true });
  const recovered = await settled(await post<AgentRun>(`${api}/runs/${occupiedRead.id}/resume`, { mode: 'agent', objective: 'use the recovered branch' }));
  assert.equal(recovered.workspacePath, checkout);
  assert.equal(recovered.branch, first.branch);
  assert.equal(recovered.headSha, tip);
});

test('只读消息入队后工作树被删除，派发时仍可继续本次对话', { timeout: 45_000 }, async t => {
  const { root, api, post, settled, saveWorkspace, send, waitFor } = await fixture(t);
  const source = await project(root, 'queued project', 'prod');
  const group = await saveWorkspace({ name: '排队回归', projectPaths: [source], projectBranches: { [source]: ['prod'] } });
  const first = await settled(await send(source, 'context for queued question', group, 'agent'));
  const holding = await post<AgentRun>(`${api}/runs/${first.id}/resume`, { mode: 'ask', objective: 'hold until checkout removed' });
  await waitFor(() => fs.access(path.join(root, 'holding')).then(() => true, () => undefined));
  let queued: AgentRun;
  try {
    queued = await post<AgentRun>(`${api}/runs/${holding.id}/resume`, { objective: 'answer queued question', mode: 'ask' });
    assert.equal(queued.status, 'queued');
    assert.equal(queued.workspacePath, first.workspacePath);
    await git(source, 'worktree', 'remove', '--', first.workspacePath);
  } finally {
    await fs.writeFile(path.join(root, 'release'), 'continue');
  }
  await settled(holding);
  const answered = await settled(queued);
  assert.equal(answered.conversationId, first.conversationId);
  assert.equal(answered.mode, 'ask');
  assert.notEqual(answered.workspacePath, first.workspacePath);
  assert.equal(answered.result, 'ok');
  await assert.rejects(fs.lstat(first.workspacePath), { code: 'ENOENT' });
  const launch = (await fs.readFile(path.join(root, 'launches.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line)).at(-1);
  assert.equal(launch.cwd, answered.workspacePath);
  assert.ok(launch.objective.startsWith('answer queued question'));
  const next = await settled(await post<AgentRun>(`${api}/runs/${answered.id}/resume`, { mode: 'agent', objective: 'resume edits after the queue' }));
  assert.equal(next.workspacePath, first.workspacePath);
  assert.equal(next.branch, first.branch);
});
