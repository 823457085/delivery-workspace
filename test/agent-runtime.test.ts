import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  agentCliFailureMessage, changedFilesSince, codexForkArguments, codexRunArguments, createAgentRuntimeService, cursorModels, cursorRunArguments,
  hasAgentTaskDependencyCycle, isAgentSessionBusyDiagnostic, listGitBranches, resolveWorkspace, snapshotGitWorkspace, switchGitWorkspaceBranch,
  resultArtifactFiles,
  type AgentRuntimeAdapter,
} from '../server/agent-runtime.js';
import { createCodexSessionSource, type CodexSessionSource } from '../server/codex-session-source.js';
import { codexChildEnvironment } from '../server/cli-runtime.js';
import { buildAgentConversationList } from '../src/features/agent-workbench/conversation.js';
import type { AgentRun, CodexSessionSummary, CodexSessionTurn } from '../shared/agent-runtime.js';

const exec = promisify(execFile);
const workspace = { workspacePath: '/test/repository', branch: 'feature/test', headSha: 'abc123' };

test('Agent 任务依赖拒绝直接或间接循环，保持可调度图', () => {
  const task = (dependsOnConversationIds: string[]) => ({ task: {
    parentConversationId: 'main', dependsOnConversationIds, role: 'worker' as const, title: 'task', source: 'manual' as const,
  } });
  const graph = new Map([
    ['worker-a', task(['worker-b'])],
    ['worker-b', task([])],
  ]);
  const resolve = (id: string) => graph.get(id);
  assert.equal(hasAgentTaskDependencyCycle('worker-b', ['worker-a'], resolve), true);
  assert.equal(hasAgentTaskDependencyCycle('main', ['worker-a'], resolve), false);
});

const health = (provider: 'codex' | 'cursor') => ({ provider, label: `${provider} test`, binary: `/test/${provider}`,
  version: 'test', authenticated: true, ready: true, message: 'ready', modes: ['agent', 'plan', 'ask'] as ('agent' | 'plan' | 'ask')[],
  models: [{ id: '', label: '默认', ...(provider === 'codex' ? { efforts: ['low', 'high'] as ('low' | 'high')[], defaultEffort: 'high' as const } : {}) },
    { id: 'test-model', label: 'Test Model', ...(provider === 'codex' ? { efforts: ['low', 'high'] as ('low' | 'high')[], defaultEffort: 'high' as const } : {}) },
    { id: 'second-model', label: 'Second Model', ...(provider === 'codex' ? { efforts: ['low', 'high'] as ('low' | 'high')[], defaultEffort: 'high' as const } : {}) }], defaultModel: '', writable: true,
  checkedAt: new Date().toISOString() });

function controlledAdapter(provider: 'codex' | 'cursor') {
  let finish!: (value: string) => void;
  let fail!: (error: Error) => void;
  const completion = new Promise<string>((resolve, reject) => { finish = resolve; fail = reject; });
  const adapter: AgentRuntimeAdapter = { id: provider, health: async () => health(provider),
    execute: async (context) => {
      context.onPid(provider === 'codex' ? 101 : 202);
      context.onSession(`${provider}-session-1234`);
      context.onEvent('lifecycle', `${provider} started`);
      context.signal.addEventListener('abort', () => fail(new Error('stopped')), { once: true });
      return completion;
    } };
  return { adapter, finish };
}

test('桌面等待结束后重新采集基线，不把其他轮次的改动归到新步骤', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop-wait-baseline-'));
  const source = path.join(root, 'source'); await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'previous.txt'), 'before');
  await fs.writeFile(path.join(source, 'current.txt'), 'before');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    await fs.writeFile(path.join(source, 'previous.txt'), 'other native turn finished');
    await context.onBeforeTurn!();
    await fs.writeFile(path.join(source, 'current.txt'), 'this turn changed');
    return 'done';
  } };
  const service = await createAgentRuntimeService(path.join(root, 'data'), { adapters: [adapter] });
  try {
    const run = await service.start({ provider: 'codex', model: '', mode: 'agent', objective: 'test', workspacePath: source });
    for (let i = 0; i < 100 && !run.resultReady; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(run.status, 'completed');
    assert.equal(run.resultReady, true);
    assert.deepEqual(run.changedFiles?.map(file => file.path), ['current.txt']);
  } finally { await service.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('Cursor 默认信任本轮实际目录，隔离与重试不沿用其他路径且权限不变', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'cursor-trust-'));
  const received: AgentRun[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'cursor', health: async () => health('cursor'),
    execute: async context => { received.push(context.run); throw new Error('fixture failure'); } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter],
    resolveWorkspace: async workspacePath => ({ ...workspace, workspacePath }),
    createIsolatedWorkspace: async workspacePath => ({ ...workspace, workspacePath: '/test/isolated', sourceWorkspacePath: workspacePath,
      isolatedWorkspace: true, baseBranch: workspace.branch }) });
  try {
    const input = { provider: 'cursor' as const, mode: 'agent' as const, model: 'test-model', objective: 'test', workspacePath: workspace.workspacePath };
    await assert.rejects(service.start({ ...input, cursorTrustPath: '/unconfirmed' }), /信任确认/);
    const isolated = await service.start({ ...input, isolateWorkspace: true });
    assert.equal(isolated.cursorTrustPath, '/test/isolated');
    assert.equal(isolated.accessMode, 'full');
    for (let attempt = 0; attempt < 50 && isolated.status !== 'failed'; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(isolated.status, 'failed');
    await assert.rejects(service.retry(isolated.id, input.workspacePath), /当前会话目录不一致/);
    const retried = await service.retry(isolated.id);
    assert.equal(retried.cursorTrustPath, isolated.workspacePath);
    assert.equal(retried.parentRunId, isolated.id);
    const fresh = await service.start(input);
    assert.equal(fresh.cursorTrustPath, fresh.workspacePath);
    const readOnly = await service.start({ ...input, mode: 'ask', accessMode: 'workspace', workspacePath: '/test/read-only' });
    assert.equal(readOnly.cursorTrustPath, '/test/read-only');
    assert.equal(readOnly.mode, 'ask');
    assert.equal(readOnly.accessMode, 'workspace');
    assert.ok(received.some(run => run.cursorTrustPath === '/test/isolated'));
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 失败重试沿用会话速度选择', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-speed-retry-'));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    context.onSession('codex-speed-session');
    throw new Error('fixture failure');
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const first = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model', serviceTier: 'default',
      objective: '失败运行', workspacePath: '/selected' });
    for (let i = 0; i < 50 && first.status !== 'failed'; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(first.status, 'failed');
    const retried = await service.retry(first.id);
    assert.equal(retried.serviceTier, 'default');
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('两种执行器收到发送时的笔记快照；引用解析失败不创建运行', { timeout: 10000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-note-context-'));
  const received: AgentRun[] = [];
  let complete!: () => void;
  const executed = new Promise<void>(resolve => { complete = resolve; });
  const adapters: AgentRuntimeAdapter[] = (['codex', 'cursor'] as const).map(provider => ({
    id: provider, health: async () => health(provider), execute: async context => { received.push(context.run); if (received.length === 2) complete(); return '已读取'; },
  }));
  const service = await createAgentRuntimeService(directory, { adapters, resolveWorkspace: async () => workspace,
    resolveKnowledge: async objective => { if (objective === '无效引用') throw new Error('笔记未绑定'); return '发送时的笔记资料'; } });
  try {
    for (const provider of ['codex', 'cursor'] as const) {
      const run = await service.start({ provider, mode: 'ask', model: 'test-model', objective: '参考笔记', workspacePath: workspace.workspacePath });
      assert.equal(run.objective, '参考笔记');
      assert.equal(run.knowledgeContext, '发送时的笔记资料');
    }
    await assert.rejects(service.start({ provider: 'codex', mode: 'ask', model: 'test-model', objective: '无效引用', workspacePath: workspace.workspacePath }), /笔记未绑定/);
    await executed;
    assert.equal(received.length, 2);
    assert.ok(received.every(run => run.knowledgeContext === '发送时的笔记资料'));
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('只读模式保持工作区限制，Agent 模式默认使用完全访问', () => {
  const codex = codexRunArguments('/repo', 'ask', 'test-model', 'high', '', ['/private/image-a.png', '/private/image-b.webp']);
  assert.deepEqual(codex.slice(0, 3), ['exec', '--cd', '/repo']);
  assert.ok(codex.includes('sandbox_mode="read-only"'));
  assert.ok(codex.includes('approval_policy="never"'));
  assert.ok(!codex.includes('sandbox_workspace_write.network_access=true'));
  assert.deepEqual(codex.slice(codex.indexOf('--model'), codex.indexOf('--model') + 2), ['--model', 'test-model']);
  assert.ok(codex.includes('model_reasoning_effort="high"'));
  assert.deepEqual(codex.filter((value) => value === '--image').length, 2);
  assert.ok(codex.includes('/private/image-a.png'));
  assert.ok(!codex.some((value) => /dangerously|bypass/i.test(value)));
  const forkedCodex = codexForkArguments('agent', 'test-model', 'high', 'codex-session-1234');
  assert.deepEqual(forkedCodex.slice(0, 4), ['exec', 'fork', 'codex-session-1234', '-c']);
  assert.ok(forkedCodex.includes('sandbox_mode="danger-full-access"'));
  assert.ok(!forkedCodex.includes('sandbox_workspace_write.network_access=true'));
  assert.ok(!forkedCodex.some((value) => /dangerously|bypass/i.test(value)));
  const resumedCodex = codexRunArguments('/repo', 'agent', 'test-model', 'xhigh', 'codex-session-1234', ['/private/resume.png']);
  assert.deepEqual(resumedCodex.slice(0, 3), ['exec', 'resume', 'codex-session-1234']);
  assert.ok(resumedCodex.includes('sandbox_mode="danger-full-access"'));
  assert.ok(!resumedCodex.includes('sandbox_workspace_write.network_access=true'));
  assert.deepEqual(resumedCodex.slice(-3), ['--image', '/private/resume.png', '-']);
  const fullCodex = codexRunArguments('/repo', 'agent', 'test-model', 'high', '', [], 'full');
  assert.ok(fullCodex.includes('sandbox_mode="danger-full-access"'));
  assert.ok(fullCodex.includes('approval_policy="never"'));
  assert.ok(!fullCodex.includes('sandbox_workspace_write.network_access=true'));
  assert.ok(!fullCodex.some((value) => /dangerously|bypass/i.test(value)));
  const readOnlyCodex = codexRunArguments('/repo', 'ask', 'test-model', 'high', '', [], 'full');
  assert.ok(readOnlyCodex.includes('sandbox_mode="read-only"'));

  const cursor = cursorRunArguments('/repo', 'plan', 'test-model', 'cursor-session-1234', '只读分析');
  assert.deepEqual(cursor.slice(0, 5), ['-p', '--output-format', 'stream-json', '--mode', 'plan']);
  assert.ok(cursor.includes('enabled'));
  assert.deepEqual(cursor.slice(cursor.indexOf('--model'), cursor.indexOf('--model') + 2), ['--model', 'test-model']);
  assert.ok(cursor.includes('cursor-session-1234'));
  assert.ok(!cursor.some((value) => ['--force', '--yolo', '--trust'].includes(value)));
  const cursorAgent = cursorRunArguments('/repo', 'agent', 'test-model');
  assert.ok(cursorAgent.includes('--force'));
  assert.deepEqual(cursorAgent.slice(cursorAgent.indexOf('--sandbox'), cursorAgent.indexOf('--sandbox') + 2), ['--sandbox', 'disabled']);
  assert.ok(!cursorAgent.includes('--mode'));
  assert.ok(!cursorAgent.some((value) => ['--yolo', '--trust'].includes(value)));
  const fullCursor = cursorRunArguments('/repo', 'agent', 'test-model', '', '', 'full');
  assert.ok(fullCursor.includes('--force'));
  assert.deepEqual(fullCursor.slice(fullCursor.indexOf('--sandbox'), fullCursor.indexOf('--sandbox') + 2), ['--sandbox', 'disabled']);
  assert.ok(!fullCursor.includes('--auto-review'));
});

test('Codex 子进程不继承桌面父会话和工具管道', () => {
  const environment = codexChildEnvironment({ PATH: '/bin', CODEX_SESSION_ID: 'parent-session',
    CODEX_THREAD_ID: 'parent-thread', CODEX_APP_TOOLS_PIPE_PATH: '/tmp/desktop.sock',
    CODEX_INTERNAL_ORIGINATOR_OVERRIDE: 'Codex Desktop', CODEX_PERMISSION_PROFILE: ':danger-full-access', CODEX_CI: '1' });
  assert.equal(environment.PATH, '/bin');
  assert.equal(environment.CODEX_CI, '1');
  assert.equal(environment.CODEX_SESSION_ID, undefined);
  assert.equal(environment.CODEX_THREAD_ID, undefined);
  assert.equal(environment.CODEX_APP_TOOLS_PIPE_PATH, undefined);
  assert.equal(environment.CODEX_INTERNAL_ORIGINATOR_OVERRIDE, undefined);
  assert.equal(environment.CODEX_PERMISSION_PROFILE, undefined);
});

test('Cursor 模型解析忽略 CLI 提示并保留真实和参数化模型', () => {
  const output = [
    'Available models', '',
    '\x1b[32mauto\x1b[0m - Auto (current, default)',
    'composer-2.5 - Composer 2.5',
    '- cursor-grok-4.6-high-fast - Cursor Grok 4.6 Fast',
    'claude-opus-4-8[context=1m,effort=high,fast=false] - Claude Opus',
    'custom:model',
    'composer-2.5 - Composer 2.5', '',
    "Tip: use --model <id> (or /model <id> in interactive mode) to switch. Parameterized models also accept quoted overrides, e.g. --model 'claude-opus-4-8[context=1m,effort=high,fast=false]'.",
  ].join('\r\n');
  assert.deepEqual(cursorModels(output).map(({ id }) => id), [
    '', 'auto', 'composer-2.5', 'cursor-grok-4.6-high-fast',
    'claude-opus-4-8[context=1m,effort=high,fast=false]', 'custom:model',
  ]);
  assert.deepEqual(cursorModels('Available models\nTip: use --model <id> to switch.'), cursorModels(''));
});

test('Agent 工作区快照只返回本轮真实改动的文件', async () => {
  const repository = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-changed-files-'));
  try {
    await exec('git', ['init', '-b', 'main', repository]);
    await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
    await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
    await fs.writeFile(path.join(repository, 'modified.ts'), 'before\n');
    await fs.writeFile(path.join(repository, 'deleted.ts'), 'delete me\n');
    await exec('git', ['-C', repository, 'add', '.']);
    await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
    await fs.writeFile(path.join(repository, 'preexisting.ts'), 'dirty before\n');
    const before = await snapshotGitWorkspace(repository);

    await fs.writeFile(path.join(repository, 'modified.ts'), 'after\n');
    await fs.rm(path.join(repository, 'deleted.ts'));
    await fs.writeFile(path.join(repository, 'added.ts'), 'new\n');
    await fs.writeFile(path.join(repository, 'preexisting.ts'), 'dirty after\n');
    await exec('git', ['-C', repository, 'add', '.']);
    await exec('git', ['-C', repository, 'commit', '-m', 'agent changes']);

    assert.deepEqual(await changedFilesSince(repository, before), [
      { path: 'added.ts', status: 'added' },
      { path: 'deleted.ts', status: 'deleted' },
      { path: 'modified.ts', status: 'modified' },
      { path: 'preexisting.ts', status: 'added' },
    ]);
  } finally { await fs.rm(repository, { recursive: true, force: true }); }
});

test('宿主数据和日志不计入 Agent 本轮改动，源码与其他 .local 文件仍保留', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agent-host-snapshot-')));
  const data = path.join(root, '.local', 'data'), logs = path.join(root, '.local', 'logs');
  await fs.mkdir(data, { recursive: true }); await fs.mkdir(logs, { recursive: true });
  await fs.mkdir(path.join(root, 'src'));
  await fs.writeFile(path.join(data, 'port-monitor-state.json'), '{}');
  await fs.writeFile(path.join(logs, 'pm2-out.log'), 'before');
  await fs.writeFile(path.join(root, 'src', 'feature.ts'), 'before');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    await context.onBeforeTurn!();
    await fs.writeFile(path.join(data, 'port-monitor-state.json'), '{"updated":true}');
    await fs.writeFile(path.join(logs, 'pm2-out.log'), 'host updated');
    await fs.writeFile(path.join(root, 'src', 'feature.ts'), 'source changed');
    await fs.writeFile(path.join(root, '.local', 'project-note.txt'), 'project changed');
    return 'done';
  } };
  const service = await createAgentRuntimeService(path.join(data, 'agent-runtimes'), { adapters: [adapter],
    workspaceSnapshotExclusions: [data, logs] });
  try {
    const run = await service.start({ provider: 'codex', model: '', mode: 'agent', objective: 'test', workspacePath: root });
    for (let i = 0; i < 100 && !run.resultReady; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(run.resultReady, true);
    assert.deepEqual(run.changedFiles?.map(file => file.path), ['.local/project-note.txt', 'src/feature.ts']);
  } finally { await service.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('数据目录中的业务工作区不被宿主目录或自身排除项整体忽略', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agent-nested-snapshot-')));
  const data = path.join(root, 'data'), source = path.join(data, 'workspaces', 'business');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'value.ts'), 'before');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => {
    await fs.writeFile(path.join(source, 'value.ts'), 'business changed'); return 'done';
  } };
  const service = await createAgentRuntimeService(path.join(data, 'agent-runtimes'), { adapters: [adapter],
    workspaceSnapshotExclusions: [data, source] });
  try {
    const run = await service.start({ provider: 'codex', model: '', mode: 'agent', objective: 'test', workspacePath: source });
    for (let i = 0; i < 100 && !run.resultReady; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(run.resultReady, true);
    assert.deepEqual(run.changedFiles?.map(file => file.path), ['value.ts']);
  } finally { await service.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('旧快照与 Git 提交差异同样排除宿主目录，保留其他真实改动', async context => {
  for (const git of [false, true]) {
    await context.test(git ? 'Git 提交差异' : '旧普通目录快照', async () => {
      const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'agent-excluded-diff-')));
      const data = path.join(root, '.local', 'data');
      try {
        await fs.mkdir(data, { recursive: true });
        await fs.writeFile(path.join(data, 'state.json'), '{}');
        await fs.writeFile(path.join(root, 'source.ts'), 'before');
        if (git) {
          await exec('git', ['init', '-b', 'main', root]);
          await exec('git', ['-C', root, 'config', 'user.email', 'delivery@example.test']);
          await exec('git', ['-C', root, 'config', 'user.name', 'Delivery Test']);
          await exec('git', ['-C', root, 'add', '.']);
          await exec('git', ['-C', root, 'commit', '-m', 'initial']);
        }
        const before = await snapshotGitWorkspace(root);
        await fs.writeFile(path.join(data, 'state.json'), '{"host":true}');
        await fs.writeFile(path.join(root, 'source.ts'), 'source changed');
        await fs.writeFile(path.join(root, '.local', 'project-note.txt'), 'project changed');
        if (git) {
          await exec('git', ['-C', root, 'add', '.']);
          await exec('git', ['-C', root, 'commit', '-m', 'changes']);
        }
        const changed = await changedFilesSince(root, before, [path.join(data, '.')]);
        assert.deepEqual(changed.map(file => file.path), ['.local/project-note.txt', 'source.ts']);
      } finally { await fs.rm(root, { recursive: true, force: true }); }
    });
  }
});

test('普通文件夹可作为 Agent 工作区并保留文件候选与改动记录', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-plain-runtime-'));
  const plainWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-plain-workspace-'));
  await fs.mkdir(path.join(plainWorkspace, 'assets'), { recursive: true });
  await fs.mkdir(path.join(plainWorkspace, 'src'), { recursive: true });
  await fs.writeFile(path.join(plainWorkspace, 'assets', 'icon.svg'), '<svg />');
  await fs.writeFile(path.join(plainWorkspace, 'src', 'payment.ts'), 'const title = "支付渠道";\nconst fallback = "渠道";\n');
  await fs.writeFile(path.join(plainWorkspace, '.env.test'), 'PRIVATE_LABEL=支付渠道\n');
  await fs.writeFile(path.join(plainWorkspace, 'remove.txt'), 'remove');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '已完成' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  try {
    const identity = await resolveWorkspace(plainWorkspace);
    assert.deepEqual(identity, { workspacePath: await fs.realpath(plainWorkspace), branch: '', headSha: '' });
    assert.deepEqual(await service.workspaceBranches(plainWorkspace), {
      workspacePath: await fs.realpath(plainWorkspace), current: '', branches: [],
    });
    assert.deepEqual((await service.workspaceFiles(plainWorkspace, 'icon')).files, ['assets/icon.svg']);
    const knowledge = await service.workspaceKnowledge(plainWorkspace, '支付渠道');
    assert.deepEqual(knowledge.matches, [{ path: 'src/payment.ts', line: 1, excerpt: 'const title = "支付渠道";' }]);
    assert.equal(knowledge.scannedFiles > 0, true);
    assert.equal(knowledge.matches.some((item) => item.path === '.env.test'), false);

    const before = await snapshotGitWorkspace(plainWorkspace);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await fs.writeFile(path.join(plainWorkspace, 'assets', 'icon.svg'), '<svg>changed</svg>');
    await fs.writeFile(path.join(plainWorkspace, 'added.txt'), 'added');
    await fs.rm(path.join(plainWorkspace, 'remove.txt'));
    assert.deepEqual(await changedFilesSince(plainWorkspace, before), [
      { path: 'added.txt', status: 'added' },
      { path: 'assets/icon.svg', status: 'modified' },
      { path: 'remove.txt', status: 'deleted' },
    ]);

    const run = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '整理图片资源',
      workspacePath: plainWorkspace });
    assert.equal(run.workspacePath, await fs.realpath(plainWorkspace));
    assert.equal(run.branch, '');
    assert.equal(run.headSha, '');
  } finally {
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
    await fs.rm(plainWorkspace, { recursive: true, force: true });
  }
});

test('Agent 最终回复中的本地文件链接会记录为生成产物', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-artifact-'));
  const workspace = await fs.realpath(directory);
  const artifact = path.join(directory, 'openapi.json');
  try {
    await fs.writeFile(artifact, '{}\n');
    assert.deepEqual(await resultArtifactFiles('/repo', `已生成：[下载 openapi.json](${artifact})`), [
      { path: artifact, status: 'generated' },
    ]);
    assert.deepEqual(await resultArtifactFiles('/repo', '[过期文件](/private/tmp/not-found.json)'), []);
    assert.deepEqual(await resultArtifactFiles(workspace,
      `[带行号的 openapi.json](${artifact}:53368) [尖括号路径](<${artifact}:12:3>)`), [
      { path: 'openapi.json', status: 'generated' },
    ]);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('复核轮无文件改动时仍从结构化报告恢复交付文件，拒绝不存在和越界产物', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-report-output-'));
  const workspace = path.join(await fs.realpath(directory), 'workspace');
  await fs.mkdir(workspace);
  const filename = '最新 复测.xlsx', artifact = path.join(workspace, filename);
  const outside = path.join(directory, 'outside.xlsx');
  const report = (output: object) => '```delivery-report\n' + JSON.stringify({ taskResult: { status: 'succeeded', ...output } }) + '\n```';
  try {
    await fs.writeFile(artifact, 'xlsx'); await fs.writeFile(outside, 'private');
    await fs.symlink(outside, path.join(workspace, 'linked.xlsx'));
    assert.deepEqual(await resultArtifactFiles(workspace, report({ output: { path: artifact, sha256: 'hash' }, outputFile: filename })),
      [{ path: filename, status: 'generated' }]);
    for (const outputFile of ['missing.xlsx', '../outside.xlsx', outside, 'linked.xlsx']) {
      assert.deepEqual(await resultArtifactFiles(workspace, report({ outputFile })), []);
    }
    assert.deepEqual(await resultArtifactFiles(workspace, '```delivery-report\ninvalid\n```'), []);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('CLI 诊断只在明确占用时标记会话忙，并区分会话不存在', () => {
  assert.equal(isAgentSessionBusyDiagnostic('thread already running with an active turn'), true);
  assert.match(agentCliFailureMessage('codex', 1, 'session is locked by another process'), /其他 Codex 窗口运行/);
  assert.match(agentCliFailureMessage('codex', 1, 'no session found for id'), /找不到原会话/);
  assert.doesNotMatch(agentCliFailureMessage('codex', 1, 'failed to parse session metadata'), /其他 Codex 窗口运行/);
});

test('服务端拒绝不属于当前执行器的模型', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-model-test-'));
  const adapter = controlledAdapter('codex');
  const service = await createAgentRuntimeService(directory, { adapters: [adapter.adapter], resolveWorkspace: async () => workspace });
  try {
    await assert.rejects(service.start({ provider: 'codex', mode: 'agent', model: 'unknown-model',
      objective: '执行任务', workspacePath: '/selected' }), /所选模型不受当前执行器支持/);
    await assert.rejects(service.start({ provider: 'codex', mode: 'agent', model: 'test-model', reasoningEffort: 'ultra',
      objective: '执行任务', workspacePath: '/selected' }), /所选推理强度不受当前模型支持/);
    await assert.rejects(service.start({ provider: 'codex', mode: 'ask', accessMode: 'full', model: 'test-model',
      objective: '只读问题', workspacePath: '/selected' }), /只有 Agent 模式可使用完全访问/);
  } finally { adapter.finish('done'); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('两种 CLI 都接收纯图片，Cursor 使用验证后的文件路径且共享附件不被提前清理', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-image-runtime-test-'));
  const receivedImages: string[][] = [];
  const removedIds: string[][] = [];
  const codex: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    receivedImages.push(context.imagePaths);
    context.onSession('codex-image-session');
    return '图片已处理';
  } };
  const cursorFiles: { name: string; path: string }[][] = [];
  const cursor: AgentRuntimeAdapter = { id: 'cursor', health: async () => health('cursor'), execute: async context => {
    cursorFiles.push(context.fileAttachments); context.onSession('cursor-image-session'); return '图片已处理';
  } };
  const attachment = { id: '11111111-1111-1111-1111-111111111111', name: '页面截图.png', mimeType: 'image/png' as const,
    size: 128, url: '/api/agent-runtimes/attachments/11111111-1111-1111-1111-111111111111' };
  const service = await createAgentRuntimeService(directory, { adapters: [codex, cursor], resolveWorkspace: async () => workspace,
    resolveAttachments: async (ids) => ids.map(() => ({ attachment, filePath: '/private/validated-image.png' })),
    removeAttachments: async (ids) => { removedIds.push(ids); } });
  try {
    const run = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model', objective: '', workspacePath: '/selected',
      attachmentIds: [attachment.id] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(run.objective, '请分析已附加的图片。');
    assert.deepEqual(run.attachments, [attachment]);
    assert.deepEqual(receivedImages, [['/private/validated-image.png']]);
    const cursorRun = await service.start({ provider: 'cursor', mode: 'ask', model: 'test-model', objective: '',
      workspacePath: '/selected', attachmentIds: [attachment.id] });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(cursorRun.objective, '请分析已附加的图片。');
    assert.deepEqual(cursorFiles, [[{ name: attachment.name, path: '/private/validated-image.png' }]]);
    assert.deepEqual(await service.removeConversation(run.id), { deleted: 1 });
    assert.ok(removedIds.every(ids => !ids.includes(attachment.id)));
    assert.deepEqual(await service.removeConversation(cursorRun.id), { deleted: 1 });
    assert.deepEqual(removedIds.at(-1), [attachment.id]);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('XLSX 附件作为本地文件路径传给 Codex，不混入图片输入', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-file-runtime-test-'));
  const received: { images: string[]; files: { name: string; path: string }[] }[] = [];
  const attachment = { id: '22222222-2222-2222-2222-222222222222', name: '报表.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const,
    size: 128, url: '/api/agent-runtimes/attachments/22222222-2222-2222-2222-222222222222' };
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    received.push({ images: context.imagePaths, files: context.fileAttachments });
    context.onSession('codex-file-session');
    return '文件已处理';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace,
    resolveAttachments: async () => [{ attachment, filePath: '/private/validated-report.xlsx' }] });
  try {
    const run = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model', objective: '',
      workspacePath: '/selected', attachmentIds: [attachment.id] });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(run.objective, '请分析已附加的文件。');
    assert.deepEqual(run.attachments, [attachment]);
    assert.deepEqual(received, [{ images: [], files: [{ name: '报表.xlsx', path: '/private/validated-report.xlsx' }] }]);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('当前会话插入文件时把已验证路径送达同一轮', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-live-file-test-'));
  const attachment = { id: '33333333-3333-3333-3333-333333333333', name: '数据.csv', mimeType: 'text/csv',
    size: 5, url: '/api/agent-runtimes/attachments/33333333-3333-3333-3333-333333333333' };
  let finish!: () => void;
  let received: { text: string; imagePaths: string[] } | undefined;
  const completion = new Promise<string>(resolve => { finish = () => resolve('完成'); });
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    context.onSession('codex-live-file-session');
    context.onSteer?.(async input => { received = input; });
    return completion;
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace,
    resolveAttachments: async () => [{ attachment, filePath: '/private/validated-data.csv' }] });
  try {
    const run = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '先处理任务', workspacePath: '/selected' });
    for (let attempt = 0; attempt < 50 && !run.liveInputReady; attempt += 1) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(run.liveInputReady, true);
    await service.resume(run.id, '', 'test-model', 'high', [attachment.id], undefined, 'next');
    assert.match(received?.text || '', /数据\.csv/);
    assert.match(received?.text || '', /\/private\/validated-data\.csv/);
    assert.deepEqual(received?.imagePaths, []);
    assert.deepEqual(run.supplements?.[0].attachments, [attachment]);
  } finally { finish(); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('自定义模型按 CLI 隔离持久化，且不允许覆盖内置模型', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-custom-model-test-'));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    await assert.rejects(service.addCustomModel({ provider: 'codex', modelId: 'test-model', label: '重复' }), /已在执行器列表/);
    const created = await service.addCustomModel({ provider: 'codex', modelId: 'team-model-v1', label: '团队模型' });
    const option = (await service.dashboard()).runtimes[0].models.find((model) => model.id === 'team-model-v1');
    assert.equal(option?.label, '团队模型');
    assert.equal(option?.customId, created.id);
    assert.ok(option?.efforts?.includes('ultra'));
  } finally { await service.close(); }
  const recovered = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const option = (await recovered.dashboard()).runtimes[0].models.find((model) => model.id === 'team-model-v1');
    assert.ok(option?.customId);
    await recovered.removeCustomModel(option!.customId!);
    assert.equal((await recovered.dashboard()).runtimes[0].models.some((model) => model.id === 'team-model-v1'), false);
  } finally { await recovered.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('会话标题支持修改并在服务重启后保留', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-conversation-title-test-'));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '完成' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  let runId = '';
  try {
    const run = await service.start({ provider: 'codex', mode: 'ask', model: '', objective: '原始标题', workspacePath: '/selected' });
    runId = run.id;
    assert.deepEqual(await service.updateConversationTitle(run.id, '  自定义标题  '), { id: run.id, title: '自定义标题' });
    assert.equal((await service.dashboard()).conversationTitles[run.id], '自定义标题');
    await assert.rejects(service.updateConversationTitle('missing-session', '无效标题'), /找不到该 Agent 会话/);
  } finally { await service.close(); }
  const recovered = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    assert.equal((await recovered.dashboard()).conversationTitles[runId], '自定义标题');
  } finally { await recovered.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('@ 文件候选只返回当前 Git 工作区的相对路径', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-files-test-'));
  const repository = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-repository-test-'));
  await exec('git', ['init', repository]);
  await fs.mkdir(path.join(repository, 'src'), { recursive: true });
  await fs.writeFile(path.join(repository, 'src', 'main.ts'), 'export {};');
  await fs.writeFile(path.join(repository, 'src', '中文 文件.ts'), 'const value = "路径检索";\n');
  await fs.writeFile(path.join(repository, 'README.md'), '# test');
  await exec('git', ['-C', repository, 'add', '.']);
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  try {
    const result = await service.workspaceFiles(repository, 'main');
    assert.equal(result.workspacePath, await fs.realpath(repository));
    assert.deepEqual(result.files, ['src/main.ts']);
    assert.ok(result.files.every((file) => !path.isAbsolute(file)));
    assert.deepEqual((await service.workspaceKnowledge(repository, 'export')).matches,
      [{ path: 'src/main.ts', line: 1, excerpt: 'export {};' }]);
    assert.deepEqual((await service.workspaceFiles(repository, '中文')).files, ['src/中文 文件.ts']);
    assert.deepEqual((await service.workspaceKnowledge(repository, '路径检索')).matches,
      [{ path: 'src/中文 文件.ts', line: 1, excerpt: 'const value = "路径检索";' }]);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); await fs.rm(repository, { recursive: true, force: true }); }
});

test('新会话优先复用已有分支的工作树，必要时才安全切换原工作区', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-branch-test-'));
  const repository = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-branch-repository-'));
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), '# main\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  await exec('git', ['-C', repository, 'switch', '-c', 'feature/demo']);
  await exec('git', ['-C', repository, 'switch', 'main']);
  const linked = path.join(directory, '已有 工作树');
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/linked', linked]);
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '已完成' };
  const cursorAdapter: AgentRuntimeAdapter = { ...adapter, id: 'cursor', health: async () => health('cursor') };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter, cursorAdapter] });
  try {
    const state = await listGitBranches(repository);
    assert.equal(state.current, 'main');
    assert.deepEqual(state.branches, ['feature/demo', 'feature/linked', 'main']);

    await fs.writeFile(path.join(repository, 'README.md'), '# dirty\n');
    await assert.rejects(switchGitWorkspaceBranch(repository, 'feature/demo'), /存在未提交改动/);
    const beforeWorktrees = (await exec('git', ['-C', repository, 'worktree', 'list', '--porcelain'])).stdout;
    const input = { provider: 'codex' as const, mode: 'agent' as const, model: 'test-model', objective: '在所选分支工作',
      workspacePath: repository, branch: 'feature/linked', isolateWorkspace: false };
    await assert.rejects(service.start({ ...input, provider: 'cursor', cursorTrustPath: await fs.realpath(repository) }), /信任确认/);
    const reused = await service.start(input);
    assert.equal(reused.workspacePath, await fs.realpath(linked));
    assert.equal(reused.branch, 'feature/linked');
    assert.deepEqual((await listGitBranches(repository)).branches, state.branches);
    assert.equal((await exec('git', ['-C', repository, 'worktree', 'list', '--porcelain'])).stdout, beforeWorktrees);
    assert.equal((await listGitBranches(repository)).current, 'main');
    assert.equal(await fs.readFile(path.join(repository, 'README.md'), 'utf8'), '# dirty\n');
    await fs.writeFile(path.join(repository, 'README.md'), '# main\n');

    const run = await service.start({ ...input, branch: 'feature/demo' });
    assert.equal(run.branch, 'feature/demo');
    assert.equal(run.workspacePath, await fs.realpath(repository));
    assert.equal((await exec('git', ['-C', repository, 'branch', '--show-current'])).stdout.trim(), 'feature/demo');
  } finally {
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
    await fs.rm(repository, { recursive: true, force: true });
  }
});

test('新会话从所选分支创建隔离工作区，不切换或覆盖源仓库改动', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-isolated-runtime-'));
  const repository = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-isolated-repository-'));
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), '# main\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  await exec('git', ['-C', repository, 'switch', '-c', 'feature/demo']);
  await fs.writeFile(path.join(repository, 'README.md'), '# feature\n');
  await exec('git', ['-C', repository, 'commit', '-am', 'feature']);
  await exec('git', ['-C', repository, 'switch', 'main']);
  await fs.writeFile(path.join(repository, 'README.md'), '# dirty main\n');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    context.onSession(context.resumeSessionId || `session-${context.run.id}`);
    return '已完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  try {
    const first = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '隔离执行第一项任务',
      workspacePath: repository, branch: 'feature/demo', isolateWorkspace: true });
    assert.equal(first.sourceWorkspacePath, await fs.realpath(repository));
    assert.equal(first.baseBranch, 'feature/demo');
    assert.equal(first.isolatedWorkspace, true);
    assert.notEqual(first.workspacePath, await fs.realpath(repository));
    assert.match(first.branch, /^feature\/delivery-agent-feature-demo-/);
    assert.equal(await fs.readFile(path.join(first.workspacePath, 'README.md'), 'utf8'), '# feature\n');
    assert.equal((await exec('git', ['-C', repository, 'branch', '--show-current'])).stdout.trim(), 'main');
    assert.equal(await fs.readFile(path.join(repository, 'README.md'), 'utf8'), '# dirty main\n');
    assert.match((await exec('git', ['-C', repository, 'status', '--porcelain'])).stdout, /README\.md/);

    await new Promise((resolve) => setTimeout(resolve, 20));
    const resumed = await service.resume(first.id, '继续同一会话');
    assert.equal(resumed.workspacePath, first.workspacePath);
    assert.equal(resumed.sourceWorkspacePath, first.sourceWorkspacePath);
    assert.equal(resumed.baseBranch, first.baseBranch);
    assert.equal(resumed.isolatedWorkspace, true);

    const second = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '隔离执行第二项任务',
      workspacePath: repository, branch: 'feature/demo', isolateWorkspace: true });
    assert.notEqual(second.workspacePath, first.workspacePath);
    assert.notEqual(second.branch, first.branch);
    assert.equal((await exec('git', ['-C', repository, 'branch', '--show-current'])).stdout.trim(), 'main');
    assert.equal(await fs.readFile(path.join(repository, 'README.md'), 'utf8'), '# dirty main\n');
  } finally {
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
    await fs.rm(repository, { recursive: true, force: true });
  }
});

test('同一工作区的不同写入会话串行执行，分支切换仍受保护', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-runtime-test-'));
  const codex = controlledAdapter('codex');
  const cursor = controlledAdapter('cursor');
  const service = await createAgentRuntimeService(directory, { adapters: [codex.adapter, cursor.adapter], resolveWorkspace: async () => workspace });
  try {
    const run = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '审查并修改当前模块', workspacePath: '/selected' });
    assert.equal(run.status, 'running');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal((await service.dashboard()).runs.find((item) => item.id === run.id)?.sessionId, 'codex-session-1234');
    assert.equal((await service.dashboard()).activeWorkspaceLocks.length, 1);
    const parallel = await service.start({ provider: 'cursor', mode: 'agent', model: '', objective: '新开第二个 Agent', workspacePath: '/selected' });
    assert.equal(parallel.status, 'queued');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(parallel.sessionId, '');
    assert.equal((await service.dashboard()).activeWorkspaceLocks.length, 1);
    await assert.rejects(service.start({ provider: 'cursor', mode: 'agent', model: '', objective: '并发时切换分支',
      workspacePath: '/selected', branch: 'feature/other' }), /已有 Agent 运行或排队/);
    await service.stop(run.id);
    for (let attempt = 0; attempt < 200; attempt++) {
      const current = (await service.dashboard()).runs.find(item => item.id === parallel.id);
      if (current?.status === 'running' && current.sessionId) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const stopped = (await service.dashboard()).runs.find((item) => item.id === run.id)!;
    assert.equal(stopped.status, 'cancelled');
    assert.equal(stopped.pid, null);
    assert.equal(stopped.sessionId, 'codex-session-1234');
    const stillRunning = (await service.dashboard()).runs.find((item) => item.id === parallel.id)!;
    assert.equal(stillRunning.status, 'running');
    assert.equal(stillRunning.sessionId, 'cursor-session-1234');
    assert.equal((await service.dashboard()).activeWorkspaceLocks[0]?.runId, parallel.id);
    await service.stop(parallel.id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal((await service.dashboard()).activeWorkspaceLocks.length, 0);
  } finally { codex.finish('done'); cursor.finish('done'); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('真实 Agent 模板创建隔离执行节点，并在依赖完成后自动调度复核节点', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-task-graph-runtime-'));
  const executions = new Map<string, () => void>();
  const receivedImages = new Map<string, string[]>();
  const attachment = { id: '11111111-1111-1111-1111-111111111111', name: '需求.png', mimeType: 'image/png' as const,
    size: 128, url: '/attachments/requirement' };
  const isolatedIdentities = new Map<string, { workspacePath: string; branch: string; headSha: string }>();
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => new Promise<string>((resolve) => {
    context.onSession(`session-${context.run.id}`);
    receivedImages.set(context.run.id, context.imagePaths);
    executions.set(context.run.id, () => resolve(`完成 ${context.run.objective}`));
  }) };
  const service = await createAgentRuntimeService(directory, {
    adapters: [adapter],
    resolveAttachments: async (ids) => ids.map(() => ({ attachment, filePath: '/private/requirement.png' })),
    resolveWorkspace: async (workspacePath) => isolatedIdentities.get(workspacePath) || ({ ...workspace, workspacePath }),
    createIsolatedWorkspace: async (_workspacePath, branch, workspaceId) => {
      const identity = { workspacePath: `/isolated/${workspaceId}`, branch: `codex/${workspaceId.slice(0, 8)}`, headSha: 'def456' };
      isolatedIdentities.set(identity.workspacePath, identity);
      return { ...identity, sourceWorkspacePath: workspace.workspacePath,
        baseBranch: branch || workspace.branch, isolatedWorkspace: true };
    },
  });
  const waitFor = async (predicate: () => Promise<boolean> | boolean) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('等待 Agent 任务调度超时');
  };
  try {
    const main = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', reasoningEffort: 'high',
      objective: '主任务', workspacePath: workspace.workspacePath });
    await waitFor(() => executions.has(main.id));
    const { worker, reviewer } = await service.orchestrate(main.id, { templateId: 'implement-review', objective: '完成实现',
      model: 'second-model', reasoningEffort: 'low', accessMode: 'full', attachmentIds: [attachment.id] });
    assert.deepEqual(worker.attachments, [attachment]);
    assert.deepEqual(reviewer.attachments, [attachment]);
    assert.equal(worker.model, 'second-model');
    assert.equal(worker.reasoningEffort, 'low');
    assert.equal(worker.accessMode, 'full');
    assert.equal(reviewer.model, 'second-model');
    assert.equal(reviewer.reasoningEffort, 'low');
    assert.equal(reviewer.mode, 'agent');
    assert.equal(reviewer.accessMode, 'full');
    await waitFor(() => executions.has(worker.id));
    assert.equal(worker.status, 'running');
    assert.equal(worker.task?.parentConversationId, main.id);
    assert.equal(worker.task?.role, 'worker');
    assert.equal(worker.task?.source, 'workflow');
    assert.equal(worker.task?.sourceId, 'implement-review');
    assert.equal(worker.sourceWorkspacePath, workspace.workspacePath);
    assert.notEqual(worker.workspacePath, main.workspacePath);
    assert.equal(reviewer.status, 'queued');
    assert.equal(executions.has(reviewer.id), false);
    executions.get(worker.id)!();
    await waitFor(() => executions.has(reviewer.id));
    assert.deepEqual(receivedImages.get(worker.id), ['/private/requirement.png']);
    assert.deepEqual(receivedImages.get(reviewer.id), ['/private/requirement.png']);
    assert.equal((await service.dashboard()).runs.find((run) => run.id === reviewer.id)?.status, 'running');
    executions.get(reviewer.id)!();
    executions.get(main.id)!();
    await waitFor(async () => (await service.dashboard()).runs.filter((run) => [main.id, worker.id, reviewer.id].includes(run.id))
      .every((run) => run.status === 'completed'));
  } finally {
    for (const finish of executions.values()) finish();
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('当前轮运行中可连续排入多条消息，并按顺序续接同一 CLI 会话', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-message-queue-test-'));
  const executions: { runId: string; resumeSessionId: string; finish: () => void }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      context.onSession(context.resumeSessionId || 'codex-session-queued');
      resolve(`完成 ${context.run.objective}`);
    };
    executions.push({ runId: context.run.id, resumeSessionId: context.resumeSessionId || '', finish });
    context.signal.addEventListener('abort', () => {
      if (settled) return;
      settled = true;
      reject(new Error('stopped'));
    }, { once: true });
  }) };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  const waitFor = async (predicate: () => Promise<boolean> | boolean) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('等待排队状态超时');
  };
  try {
    const first = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '第一条', workspacePath: '/selected' });
    await waitFor(() => executions.length === 1);
    assert.equal(first.sessionId, '');

    const second = await service.resume(first.id, '第二条', 'test-model', 'high');
    const third = await service.resume(second.id, '第三条', 'test-model', 'high');
    await assert.rejects(service.resume(first.id, '插入的消息', 'test-model', 'high', [], undefined, 'next'), /没有实时输入连接/);
    assert.equal(second.status, 'queued');
    assert.equal(third.status, 'queued');
    assert.equal(second.parentRunId, first.id);
    assert.equal(third.parentRunId, second.id);
    assert.match(second.events.at(-1)?.message || '', /加入当前会话队列/);
    assert.equal(executions.length, 1);

    executions[0].finish();
    await waitFor(() => executions.length === 2);
    assert.equal(executions[1].runId, second.id);
    assert.equal(executions[1].resumeSessionId, 'codex-session-queued');
    executions[1].finish();
    await waitFor(() => executions.length === 3);
    assert.equal(executions[2].runId, third.id);
    assert.equal(executions[2].resumeSessionId, 'codex-session-queued');
    executions[2].finish();
    await waitFor(async () => (await service.dashboard()).runs.find((run) => run.id === third.id)?.status === 'completed');
  } finally {
    executions.forEach((execution) => execution.finish());
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('历史运行截断后仍按同一会话排队，服务重载后队列身份不变', { timeout: 10000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-truncated-queue-test-'));
  const sessionId = 'codex-session-truncated-queue';
  const history: AgentRun[] = Array.from({ length: 100 }, (_, index) => ({
    id: `history-${index}`, parentRunId: index ? `history-${index - 1}` : 'removed-root',
    provider: 'codex', mode: 'ask', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: `历史消息 ${index}`, workspacePath: workspace.workspacePath, branch: workspace.branch, headSha: workspace.headSha,
    status: 'completed', sessionId, pid: null, result: '完成', error: '', events: [],
    createdAt: new Date(Date.parse('2026-10-02T00:00:00Z') + index * 1000).toISOString(),
    updatedAt: new Date(Date.parse('2026-10-02T00:00:00Z') + index * 1000).toISOString(),
  }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(history.reverse()));
  const executions: { runId: string; finish: () => void }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: context => new Promise<string>((resolve, reject) => {
    context.onSession(context.resumeSessionId || sessionId);
    executions.push({ runId: context.run.id, finish: () => resolve('完成') });
    context.signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
  }) };
  const waitFor = async (predicate: () => Promise<boolean> | boolean) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('等待会话队列状态超时');
  };
  try {
    let parentId = 'history-99';
    for (let phase = 0; phase < 2; phase++) {
      const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
      try {
        const before = executions.length;
        const current = await service.resume(parentId, `当前轮 ${phase}`);
        await waitFor(() => executions.length === before + 1);
        const next = await service.resume(current.id, `后续轮 ${phase}`);
        assert.equal(next.status, 'queued');
        assert.equal(executions.length, before + 1);
        executions[before].finish();
        await waitFor(() => executions.length === before + 2);
        assert.equal(executions[before + 1].runId, next.id);
        executions[before + 1].finish();
        await waitFor(async () => (await service.dashboard()).runs.find(run => run.id === next.id)?.status === 'completed');
        parentId = next.id;
      } finally {
        executions.forEach(execution => execution.finish());
        await service.close();
      }
    }
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('最近 50 条都来自同一会话时，看板仍返回另两条已保存会话的最新消息', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-dashboard-conversations-test-'));
  const conversationIds = ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'cccccccc-cccc-cccc-cccc-cccccccccccc'];
  const baseTime = Date.parse('2026-10-09T00:00:00Z');
  const makeRun = (id: string, conversationId: string, offset: number): AgentRun => ({
    id, conversationId, queueRootId: conversationId, provider: 'codex', mode: 'ask', accessMode: 'workspace',
    model: 'test-model', reasoningEffort: 'high', objective: id, workspacePath: workspace.workspacePath,
    branch: workspace.branch, headSha: workspace.headSha, status: 'completed', sessionId: `session-${conversationId}`,
    pid: null, result: '完成', error: '', events: [],
    createdAt: new Date(baseTime + offset * 1000).toISOString(),
    updatedAt: new Date(baseTime + offset * 1000).toISOString(),
  });
  const firstConversation = Array.from({ length: 60 }, (_, index) => makeRun(`first-${index}`, conversationIds[0], index + 10)).reverse();
  const stored = [...firstConversation, makeRun('third-latest', conversationIds[2], 2),
    makeRun('second-latest', conversationIds[1], 1)];
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const service = await createAgentRuntimeService(directory, { adapters: [] });
  try {
    const dashboard = await service.dashboard();
    assert.deepEqual(dashboard.runs.slice(0, 50).map((run) => run.id), stored.slice(0, 50).map((run) => run.id));
    assert.deepEqual(dashboard.runs.slice(50).map((run) => run.id), ['third-latest', 'second-latest']);
    const sidebar = buildAgentConversationList(dashboard.runs, [], {});
    assert.deepEqual(new Set(sidebar.map((conversation) => conversation.id)), new Set(conversationIds));
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('超过 100 条历史上限时保留运行中及排队父链，仍从同一物理线程续接', { timeout: 10000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-active-cap-test-'));
  const sharedSession = 'aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb';
  let finishFirst: () => void = () => {};
  const firstCompletion = new Promise<void>(resolve => { finishFirst = resolve; });
  const executions: { objective: string; resumeSessionId: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    executions.push({ objective: context.run.objective, resumeSessionId: context.resumeSessionId || '' });
    await context.onSession(context.resumeSessionId || (context.run.objective === '持久运行' ? sharedSession : `session-${context.run.id}`));
    if (context.run.objective === '持久运行') await firstCompletion;
    return '完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const first = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model',
      objective: '持久运行', workspacePath: '/selected' });
    const second = await service.resume(first.id, '排队续聊');
    for (let index = 0; index < 101; index++) {
      await service.start({ provider: 'codex', mode: 'ask', model: 'test-model',
        objective: `独立运行 ${index}`, workspacePath: '/selected' });
    }
    const saved = JSON.parse(await fs.readFile(path.join(directory, 'agent-runs.json'), 'utf8')) as AgentRun[];
    assert.ok(saved.some((run) => run.id === first.id));
    assert.ok(saved.some((run) => run.id === second.id));
    assert.equal(second.status, 'queued');
    finishFirst();
    for (let attempt = 0; attempt < 100 && !executions.some((item) => item.objective === '排队续聊'); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.deepEqual(executions.find((item) => item.objective === '排队续聊'),
      { objective: '排队续聊', resumeSessionId: sharedSession });
  } finally { finishFirst(); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('超过 100 条仍保留每个显式会话的最新消息与取消会话的已完成轮次锚点', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-explicit-conversation-cap-test-'));
  const file = path.join(directory, 'agent-runs.json');
  const sessionId = '11111111-1111-1111-1111-111111111111';
  const firstConversationId = '22222222-2222-2222-2222-222222222222';
  const secondConversationId = '33333333-3333-3333-3333-333333333333';
  const base: AgentRun = { id: '', queueRootId: '', provider: 'cursor', mode: 'ask', accessMode: 'workspace',
    model: 'test-model', reasoningEffort: '', objective: '历史消息', workspacePath: '/repo/old', branch: 'main', headSha: 'abc',
    status: 'completed', sessionId: '', pid: null, result: '', error: '', events: [],
    createdAt: '2026-10-08T00:00:00.000Z', updatedAt: '2026-10-08T00:00:01.000Z' };
  const filler = Array.from({ length: 105 }, (_, index): AgentRun => {
    const id = `00000000-0000-0000-0000-${index.toString(16).padStart(12, '0')}`;
    return { ...base, id, queueRootId: id, sessionId: `cursor-session-${index}` };
  });
  const anchor = { ...base, id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    queueRootId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', provider: 'codex' as const,
    conversationId: firstConversationId, sessionId, codexTurnId: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    createdAt: '2026-10-09T00:01:00.000Z' };
  const unverified = { ...anchor, id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    queueRootId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', codexTurnId: undefined,
    createdAt: '2026-10-09T00:02:00.000Z' };
  const cancelled = { ...anchor, id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    queueRootId: 'cccccccc-cccc-cccc-cccc-cccccccccccc', codexTurnId: undefined,
    status: 'cancelled' as const, requiresIsolation: true, objective: '取消的最新消息',
    createdAt: '2026-10-09T00:03:00.000Z' };
  const otherLatest = { ...anchor, id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
    queueRootId: 'dddddddd-dddd-dddd-dddd-dddddddddddd', conversationId: secondConversationId,
    codexTurnId: 'ffffffff-ffff-ffff-ffff-ffffffffffff', createdAt: '2026-10-09T00:04:00.000Z',
    updatedAt: '2026-10-09T00:05:00.000Z' };
  const otherPhysicalTail = { ...otherLatest, id: '99999999-9999-9999-9999-999999999999',
    createdAt: '2026-10-09T00:03:30.000Z', updatedAt: '2026-10-09T00:06:00.000Z' };
  await fs.writeFile(file, JSON.stringify([...filler, anchor, unverified, cancelled, otherLatest, otherPhysicalTail]));
  const adapter: AgentRuntimeAdapter = { id: 'cursor', health: async () => health('cursor'), execute: async () => '完成' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    await service.start({ provider: 'cursor', mode: 'ask', model: 'test-model', objective: '触发历史裁剪', workspacePath: '/selected' });
    const saved = JSON.parse(await fs.readFile(file, 'utf8')) as AgentRun[];
    const ids = new Set(saved.map((run) => run.id));
    assert.ok(ids.has(anchor.id), '保留最新已验证的 completed-turn 锚点');
    assert.ok(ids.has(cancelled.id), '保留取消会话的最新消息');
    assert.ok(ids.has(otherPhysicalTail.id), '保留较早创建但最后完成的会话消息');
    assert.ok(!ids.has(otherLatest.id), '较晚创建但先完成的消息不应取代物理尾轮');
    assert.ok(saved.length <= 104, `裁剪后运行数量应有界，实际为 ${saved.length}`);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('调整方向会停止当前轮并立即执行指定的排队消息', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-steer-test-'));
  const executions: { runId: string; resumeSessionId: string; finish: () => void }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      context.onSession(context.resumeSessionId || 'codex-session-steer');
      resolve(`完成 ${context.run.objective}`);
    };
    executions.push({ runId: context.run.id, resumeSessionId: context.resumeSessionId || '', finish });
    context.onSession(context.resumeSessionId || 'codex-session-steer');
    context.signal.addEventListener('abort', () => {
      if (settled) return;
      settled = true;
      reject(new Error('stopped'));
    }, { once: true });
  }) };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  const waitFor = async (predicate: () => Promise<boolean> | boolean) => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('等待调整方向状态超时');
  };
  try {
    const first = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective: '第一条', workspacePath: '/selected' });
    await waitFor(() => executions.length === 1);
    const second = await service.resume(first.id, '第二条', 'test-model', 'high');
    const third = await service.resume(second.id, '第三条', 'test-model', 'high');

    await service.steer(third.id);
    assert.equal(third.roundContinuationOfRunId, first.id);
    await waitFor(() => executions.length === 2);
    const dashboard = await service.dashboard();
    assert.equal(dashboard.runs.find((run) => run.id === first.id)?.status, 'cancelled');
    assert.equal(dashboard.runs.find((run) => run.id === second.id)?.status, 'queued');
    assert.equal(executions[1].runId, third.id);
    assert.equal(executions[1].resumeSessionId, 'codex-session-steer');
    assert.match(dashboard.runs.find((run) => run.id === third.id)?.events.at(-2)?.message || '', /调整方向/);

    executions[1].finish();
    await waitFor(() => executions.length === 3);
    assert.equal(executions[2].runId, second.id);
    executions[2].finish();
    await waitFor(async () => (await service.dashboard()).runs.find((run) => run.id === second.id)?.status === 'completed');
  } finally {
    executions.forEach((execution) => execution.finish());
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('运行成功后保存结果，并按精确 session id 创建续接运行', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-resume-test-'));
  const adapter: AgentRuntimeAdapter = { id: 'cursor', health: async () => health('cursor'), execute: async (context) => {
    context.onPid(303);
    context.onSession(context.resumeSessionId || 'cursor-session-5678');
    context.onEvent('message', '已读取仓库');
    return context.resumeSessionId ? '续接结果' : '初次结果';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const first = await service.start({ provider: 'cursor', mode: 'agent', model: 'test-model', objective: '解释并修改模块', workspacePath: '/selected' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal((await service.dashboard()).runs[0].result, '初次结果');
    const resumed = await service.resume(first.id, '继续解释边界', 'second-model');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const runs = (await service.dashboard()).runs;
    assert.equal(resumed.parentRunId, first.id);
    assert.equal(runs[0].sessionId, 'cursor-session-5678');
    assert.equal(runs[0].result, '续接结果');
    assert.equal(runs[0].mode, 'agent');
    assert.equal(runs[0].model, 'second-model');
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 分叉共享有本地改动的工作区，并保留独立会话', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fork-test-'));
  const repository = path.join(directory, 'repository');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), 'initial\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  const sourceTurnId = '11111111-1111-1111-1111-111111111111';
  const executions: { resumeSessionId?: string; forkSessionId?: string; forkLastTurnId?: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => ({ ...health('codex'),
    models: health('codex').models.map(model => ({ ...model, serviceTiers: [{ id: 'priority', name: 'Fast', description: '2x speed' }] })) }), execute: async (context) => {
    executions.push({ resumeSessionId: context.resumeSessionId, forkSessionId: context.forkSessionId,
      forkLastTurnId: context.forkLastTurnId });
    await context.onSession(context.forkSessionId ? 'forked-session-5678' : 'source-session-1234');
    await context.onTurn?.(context.forkSessionId ? '22222222-2222-2222-2222-222222222222' : sourceTurnId);
    return context.forkSessionId ? '分叉完成' : '原会话完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  const waitCompleted = async (runId: string) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const state = await service.dashboard();
      if (state.runs.find(run => run.id === runId)?.status === 'completed'
        && !state.activeWorkspaceLocks.some(lock => lock.runId === runId)) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('等待可观察的已完成轮次及工作区锁释放超时');
  };
  try {
    const source = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', reasoningEffort: 'high', serviceTier: 'priority',
      objective: '原会话任务', workspacePath: repository, isolateWorkspace: true });
    await waitCompleted(source.id);
    await fs.writeFile(path.join(source.workspacePath, 'README.md'), 'uncommitted\n');
    await fs.writeFile(path.join(source.workspacePath, 'draft.md'), 'untracked\n');
    const worktrees = () => exec('git', ['-C', repository, 'worktree', 'list', '--porcelain']).then(result => result.stdout);
    const before = await worktrees();
    const forked = await service.fork(source.id, '新会话继续处理');
    await waitCompleted(forked.id);
    assert.equal(forked.parentRunId, undefined);
    assert.notEqual(forked.conversationId, source.conversationId);
    assert.equal(forked.sessionId, 'forked-session-5678');
    assert.equal(forked.branch, source.branch);
    assert.equal(forked.workspacePath, source.workspacePath);
    assert.equal(forked.sourceWorkspacePath, source.sourceWorkspacePath);
    assert.equal(await fs.readFile(path.join(forked.workspacePath, 'README.md'), 'utf8'), 'uncommitted\n');
    assert.equal(await fs.readFile(path.join(forked.workspacePath, 'draft.md'), 'utf8'), 'untracked\n');
    assert.equal(await worktrees(), before);
    assert.equal(forked.serviceTier, 'priority');
    const standard = await service.resume(source.id, '常速继续', undefined, undefined, [], undefined, 'append', 'default');
    assert.equal(standard.serviceTier, 'default');
    const stored = JSON.parse(await fs.readFile(path.join(directory, 'agent-runs.json'), 'utf8')) as AgentRun[];
    assert.equal(stored.find(run => run.id === source.id)?.serviceTier, 'priority');
    assert.equal(stored.find(run => run.id === standard.id)?.serviceTier, 'default');
    for (let i = 0; i < 50 && executions.length < 3; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(executions, [
      { resumeSessionId: '', forkSessionId: '', forkLastTurnId: '' },
      { resumeSessionId: '', forkSessionId: 'source-session-1234', forkLastTurnId: sourceTurnId },
      { resumeSessionId: 'source-session-1234', forkSessionId: '', forkLastTurnId: '' },
    ]);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('未绑定项目的 Codex 侧边会话共享原会话目录', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-side-chat-'));
  const sourceTurn = '11111111-1111-1111-1111-111111111111';
  const childTurn = '22222222-2222-2222-2222-222222222222';
  const calls: { session?: string; turn?: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    calls.push({ session: context.forkSessionId, turn: context.forkLastTurnId });
    await context.onSession(context.forkSessionId ? 'child-session' : 'source-session');
    await context.onTurn?.(context.forkSessionId ? childTurn : sourceTurn);
    return '已完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  async function settled(id: string) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const run = service.snapshot().runs.find(item => item.id === id);
      if (run?.resultReady) return run;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('测试轮次未落盘');
  }
  try {
    const first = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model', objective: '原会话', workspacePath: '' });
    assert.equal(service.snapshot().projectlessFork, true);
    const source = await settled(first.id);
    await fs.writeFile(path.join(source.workspacePath, 'source-only.txt'), '原会话文件');
    const next = await service.fork(source.id, '侧边会话');
    const side = await settled(next.id);
    assert.deepEqual(calls.at(-1), { session: source.sessionId, turn: sourceTurn });
    assert.notEqual(side.conversationId, source.conversationId);
    assert.notEqual(side.sessionId, source.sessionId);
    assert.equal(side.workspacePath, source.workspacePath);
    assert.equal(side.sourceWorkspacePath, '');
    assert.equal(await fs.readFile(path.join(side.workspacePath, 'source-only.txt'), 'utf8'), '原会话文件');
  } finally {
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Codex 执行中在原工作区串行写入，在继承的独立工作区并行开发', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-running-fork-'));
  const repository = path.join(directory, 'repository');
  await exec('git', ['init', '-b', 'main', repository]);
  await fs.writeFile(path.join(repository, 'tracked.txt'), 'committed');
  await exec('git', ['-C', repository, 'add', 'tracked.txt']);
  await exec('git', ['-C', repository, '-c', 'user.name=Delivery Test', '-c', 'user.email=delivery@example.test', 'commit', '-m', 'initial']);
  const gates = new Map(['原会话第一轮', '原会话第二轮', '并行只读一'].map(objective => {
    let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    return [objective, { wait, release }] as const;
  }));
  const calls = new Map<string, { forkSessionId?: string; forkLastTurnId?: string }>();
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    const { id, objective } = context.run;
    const wait = gates.get(objective)?.wait;
    calls.set(id, { forkSessionId: context.forkSessionId, forkLastTurnId: context.forkLastTurnId });
    if (objective === '原会话第一轮') await wait;
    await context.onSession(context.resumeSessionId || `session-${id}`);
    await context.onTurn?.(randomUUID());
    await wait;
    return '完成';
  } };
  const service = await createAgentRuntimeService(path.join(directory, 'state'), { adapters: [adapter] });
  async function settled(id: string) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const { runs, activeWorkspaceLocks } = service.snapshot();
      const run = runs.find(item => item.id === id);
      if (run?.resultReady && !activeWorkspaceLocks.some(lock => lock.runId === id)) return run;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('测试轮次未完成落盘');
  }
  try {
    const first = await service.start({ provider: 'codex', mode: 'agent', accessMode: 'full', model: 'test-model',
      objective: '原会话第一轮', workspacePath: repository });
    assert.equal(first.status, 'running');
    assert.equal(first.sessionId, '');
    const fresh = await settled((await service.fork(first.id, '暂无已完成轮次，也能新建')).id);
    assert.equal(fresh.workspacePath, first.workspacePath);
    assert.notEqual(fresh.conversationId, first.conversationId);
    assert.equal(fresh.mode, 'ask');
    assert.deepEqual(calls.get(fresh.id), { forkSessionId: '', forkLastTurnId: '' });
    await assert.rejects(service.fork(first.id, '不能丢失继承上下文', undefined, undefined, [], undefined, 'agent', true), /已完成的 Codex 轮次/);
    gates.get('原会话第一轮')!.release();
    const source = await settled(first.id);

    const running = await service.resume(source.id, '原会话第二轮');
    assert.equal(running.status, 'running');
    const writer = await service.fork(running.id, '另一个写入任务', undefined, undefined, [], undefined, 'agent');
    assert.equal(writer.status, 'queued');
    assert.ok(writer.events.some(event => event.message === '等待同一工作区的写入任务完成'));
    const expectedAnchor = { forkSessionId: source.sessionId, forkLastTurnId: source.codexTurnId };
    const firstReader = await service.fork(running.id, '并行只读一');
    assert.equal(firstReader.mode, 'ask');
    assert.equal(firstReader.accessMode, 'workspace');
    const secondReader = await settled((await service.fork(source.id, '在已有侧边会话执行中继续新建')).id);
    assert.deepEqual(calls.get(firstReader.id), expectedAnchor);
    assert.deepEqual(calls.get(secondReader.id), expectedAnchor);
    assert.equal(running.status, 'running');
    assert.equal(firstReader.status, 'running');
    assert.equal(writer.status, 'queued');
    assert.equal(secondReader.workspacePath, source.workspacePath);
    assert.notEqual(secondReader.sessionId, source.sessionId);
    assert.notEqual(secondReader.sessionId, firstReader.sessionId);

    await fs.writeFile(path.join(source.workspacePath, 'tracked.txt'), 'desktop uncommitted');
    const parallel = await settled((await service.fork(running.id, '独立目录并行开发', undefined, undefined, [], undefined, 'agent', true)).id);
    assert.equal(running.status, 'running');
    assert.equal(writer.status, 'queued');
    assert.deepEqual(calls.get(parallel.id), expectedAnchor);
    assert.notEqual(parallel.sessionId, source.sessionId);
    assert.notEqual(parallel.workspacePath, source.workspacePath);
    assert.equal(parallel.sourceWorkspacePath, source.workspacePath);
    assert.equal(parallel.isolatedWorkspace, true);
    assert.match(parallel.branch, /^feature\//);
    assert.equal(parallel.mode, 'agent');
    assert.equal(parallel.accessMode, 'workspace');
    assert.equal(await fs.readFile(path.join(parallel.workspacePath, 'tracked.txt'), 'utf8'), 'committed');
    assert.equal(await fs.readFile(path.join(source.workspacePath, 'tracked.txt'), 'utf8'), 'desktop uncommitted');

    gates.get('原会话第二轮')!.release();
    await settled(writer.id);
    assert.deepEqual(calls.get(writer.id), expectedAnchor);
  } finally {
    for (const { release } of gates.values()) release();
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

function codexSourceFromRuns(sessionId: string, completedRuns: AgentRun[]): CodexSessionSource {
  const first = completedRuns[0];
  const summary: CodexSessionSummary = { id: sessionId, title: '历史 Codex 会话', preview: '历史回答',
    workspacePath: first.workspacePath, branch: first.branch, headSha: first.headSha, model: first.model,
    reasoningEffort: first.reasoningEffort, archived: false, createdAt: first.createdAt,
    updatedAt: completedRuns.at(-1)?.updatedAt || first.updatedAt };
  return { listSessions: async () => [summary], session: async (id) => {
    if (id !== sessionId) throw new Error('找不到该 Codex 会话');
    return { ...summary, turns: completedRuns.map((run) => ({ id: run.codexTurnId!, userMessage: run.objective,
      agentMessage: run.result, createdAt: run.createdAt, updatedAt: run.updatedAt, completedAt: run.updatedAt })) };
  } };
}

function legacyExplicitMigrationFixture() {
  const legacyRoot = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const secondRunId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const thirdRunId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const fourthRunId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  const foreignRunId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  const firstSessionId = '11111111-1111-1111-1111-111111111111';
  const secondSessionId = '22222222-2222-2222-2222-222222222222';
  const turnIds = ['33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444',
    '55555555-5555-5555-5555-555555555555', 'aaaaaaaa-1111-1111-1111-aaaaaaaaaaaa',
    'bbbbbbbb-1111-1111-1111-bbbbbbbbbbbb'];
  const conversationIds = ['66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777',
    '88888888-8888-8888-8888-888888888888'];
  const first: AgentRun = { id: legacyRoot, queueRootId: legacyRoot,
    provider: 'codex', mode: 'agent', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: '旧问题一', workspacePath: '/repo/isolated', sourceWorkspacePath: '/repo/base', baseBranch: 'main',
    isolatedWorkspace: true, branch: 'feature/old', headSha: 'abc', status: 'completed', sessionId: firstSessionId,
    pid: null, result: '旧回答一', error: '', events: [], createdAt: '2026-10-09T00:00:00.000Z',
    updatedAt: '2026-10-09T00:00:30.000Z' };
  const second: AgentRun = { ...first, id: secondRunId, conversationId: legacyRoot,
    parentRunId: legacyRoot, objective: '旧问题二',
    result: '旧回答二', createdAt: '2026-10-09T00:01:00.000Z', updatedAt: '2026-10-09T00:01:30.000Z' };
  const third: AgentRun = { ...first, id: thirdRunId, objective: '旧问题三',
    result: '旧回答三', createdAt: '2026-10-09T00:02:00.000Z', updatedAt: '2026-10-09T00:02:30.000Z' };
  const fourth: AgentRun = { ...first, id: fourthRunId, conversationId: legacyRoot,
    parentRunId: thirdRunId, objective: '旧问题四',
    result: '旧回答四', createdAt: '2026-10-09T00:03:00.000Z', updatedAt: '2026-10-09T00:03:30.000Z' };
  const foreign: AgentRun = { ...first, id: foreignRunId, conversationId: legacyRoot,
    sessionId: secondSessionId, objective: '另一线程旧问题',
    result: '另一线程旧回答', createdAt: '2026-10-09T00:04:00.000Z', updatedAt: '2026-10-09T00:04:30.000Z' };
  const turns: CodexSessionTurn[] = [
    { id: turnIds[0], userMessage: first.objective, agentMessage: first.result,
      createdAt: '2026-10-09T00:00:05.000Z', updatedAt: '2026-10-09T00:00:20.000Z', completedAt: '2026-10-09T00:00:20.000Z' },
    { id: turnIds[1], userMessage: second.objective, agentMessage: second.result,
      createdAt: '2026-10-09T00:01:05.000Z', updatedAt: '2026-10-09T00:01:20.000Z', completedAt: '2026-10-09T00:01:20.000Z' },
    { id: turnIds[2], userMessage: third.objective, agentMessage: third.result,
      createdAt: '2026-10-09T00:02:05.000Z', updatedAt: '2026-10-09T00:02:20.000Z', completedAt: '2026-10-09T00:02:20.000Z' },
    { id: turnIds[3], userMessage: fourth.objective, agentMessage: fourth.result,
      createdAt: '2026-10-09T00:03:05.000Z', updatedAt: '2026-10-09T00:03:20.000Z', completedAt: '2026-10-09T00:03:20.000Z' },
    { id: turnIds[4], userMessage: foreign.objective, agentMessage: foreign.result,
      createdAt: '2026-10-09T00:04:05.000Z', updatedAt: '2026-10-09T00:04:20.000Z', completedAt: '2026-10-09T00:04:20.000Z' },
  ];
  const source: CodexSessionSource = { listSessions: async () => [], session: async (id) => ({ id,
    title: '旧会话', preview: '预览', workspacePath: '/repo/isolated', branch: 'feature/old', headSha: 'abc',
    model: 'test-model', reasoningEffort: 'high', archived: false,
    createdAt: '2026-10-09T00:00:00.000Z', updatedAt: '2026-10-09T00:03:00.000Z',
    turns: (id === firstSessionId ? turns.slice(0, 4) : turns.slice(4)).map((turn) => ({ ...turn })) }) };
  const assignments = [first, second, third, fourth].map((run, index) => ({ runId: run.id,
    conversationId: conversationIds[index < 2 ? 0 : 1], codexTurnId: turnIds[index] }));
  return { legacyRoot, first, second, third, fourth, foreign, firstSessionId, secondSessionId,
    turnIds, conversationIds, source, assignments };
}

test('旧显式根可按同一 Codex 线程完整拆分，写盘失败后原归属可重试', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-legacy-root-migration-test-'));
  const file = path.join(directory, 'agent-runs.json');
  const fixture = legacyExplicitMigrationFixture();
  await fs.writeFile(file, JSON.stringify([fixture.first, fixture.second, fixture.third, fixture.fourth]));
  const service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: fixture.source });
  try {
    const diskBefore = await fs.readFile(file, 'utf8');
    const memoryBefore = structuredClone((await service.dashboard()).runs);
    await assert.rejects(service.migrateConversationIds([fixture.assignments[0]]), /全部已保存运行|映射不完整/);
    assert.equal(await fs.readFile(file, 'utf8'), diskBefore);
    assert.deepEqual((await service.dashboard()).runs, memoryBefore);

    const blockedTemporary = `${file}.${process.pid}.tmp`;
    await fs.mkdir(blockedTemporary);
    try {
      await assert.rejects(service.migrateConversationIds(fixture.assignments), /EISDIR|directory/);
      assert.equal(await fs.readFile(file, 'utf8'), diskBefore);
      assert.deepEqual((await service.dashboard()).runs, memoryBefore);
    } finally { await fs.rmdir(blockedTemporary); }

    assert.deepEqual(await service.migrateConversationIds(fixture.assignments), { updated: 4 });
    const migrated = (await service.dashboard()).runs;
    for (const [index, run] of migrated.entries()) {
      assert.equal(run.conversationId, fixture.conversationIds[index < 2 ? 0 : 1]);
      assert.equal(run.queueRootId, fixture.legacyRoot);
      assert.equal(run.codexTurnId, fixture.turnIds[index]);
      assert.equal(run.isolatedWorkspace, true);
      assert.equal(run.requiresIsolation, true);
    }
    assert.deepEqual((JSON.parse(await fs.readFile(file, 'utf8')) as AgentRun[])
      .map((run) => run.conversationId), [fixture.conversationIds[0], fixture.conversationIds[0],
      fixture.conversationIds[1], fixture.conversationIds[1]]);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('旧显式根重映射拒绝外部归属、既有 continuation 和跨 Codex 线程复用', async () => {
  const fixture = legacyExplicitMigrationFixture();
  const externalId = '99999999-9999-9999-9999-999999999999';
  const cases: { label: string; runs: AgentRun[]; assignments: typeof fixture.assignments }[] = [
    { label: '外部显式 ID', runs: [fixture.first, { ...fixture.second, conversationId: externalId }, fixture.third, fixture.fourth],
      assignments: fixture.assignments },
    { label: '既有 continuation', runs: [fixture.first, { ...fixture.second, continuation: { sessionId: externalId,
      workspacePath: '/repo/prepared', branch: 'feature/prepared', headSha: 'abc', sourceWorkspacePath: '/repo/isolated',
      baseBranch: 'feature/old', isolatedWorkspace: true } }, fixture.third, fixture.fourth],
      assignments: fixture.assignments },
    { label: '最近父链跨 A/B', runs: [fixture.first, fixture.second, fixture.third,
      { ...fixture.fourth, parentRunId: fixture.second.id }], assignments: fixture.assignments },
    { label: '旧根跨线程复用', runs: [fixture.first, fixture.second, fixture.third, fixture.fourth, fixture.foreign],
      assignments: [...fixture.assignments, { runId: fixture.foreign.id,
        conversationId: fixture.conversationIds[2], codexTurnId: fixture.turnIds[4] }] },
  ];
  for (const scenario of cases) {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-legacy-root-rejection-test-'));
    const file = path.join(directory, 'agent-runs.json');
    await fs.writeFile(file, JSON.stringify(scenario.runs));
    const service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: fixture.source });
    try {
      const diskBefore = await fs.readFile(file, 'utf8');
      const memoryBefore = structuredClone((await service.dashboard()).runs);
      await assert.rejects(service.migrateConversationIds(scenario.assignments), `${scenario.label} 应拒绝重映射`);
      assert.equal(await fs.readFile(file, 'utf8'), diskBefore);
      assert.deepEqual((await service.dashboard()).runs, memoryBefore);
    } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
  }
});

test('显式会话迁移须完整且精确核对原生已完成轮次，失败不修改内存或磁盘', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-conversation-migration-test-'));
  const file = path.join(directory, 'agent-runs.json');
  const sessionId = '11111111-1111-1111-1111-111111111111';
  const runIds = ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'];
  const conversationIds = ['cccccccc-cccc-cccc-cccc-cccccccccccc', 'dddddddd-dddd-dddd-dddd-dddddddddddd'];
  const turnIds = ['eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'ffffffff-ffff-ffff-ffff-ffffffffffff'];
  const startedAt = '2026-10-09T00:00:00.000Z';
  const finishedAt = '2026-10-09T00:00:40.000Z';
  const stored: AgentRun[] = runIds.map((id) => ({ id, queueRootId: id,
    provider: 'codex', mode: 'agent', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: '分析迁移', workspacePath: '/repo/migrate', branch: 'main', headSha: 'abc', status: 'completed',
    sessionId, pid: null, result: '完成', error: '', events: [], createdAt: startedAt, updatedAt: finishedAt }));
  await fs.writeFile(file, JSON.stringify(stored));
  const summary: CodexSessionSummary = { id: sessionId, title: '旧会话', preview: '预览', workspacePath: '/repo/migrate',
    branch: 'main', headSha: 'abc', model: 'test-model', reasoningEffort: 'high', archived: false,
    createdAt: startedAt, updatedAt: finishedAt };
  const turns: CodexSessionTurn[] = turnIds.map((id, index) => ({ id, userMessage: '分析迁移', agentMessage: '完成',
    createdAt: `2026-10-09T00:00:${String(index + 1).padStart(2, '0')}.000Z`,
    updatedAt: `2026-10-09T00:00:${String(index + 20).padStart(2, '0')}.000Z`,
    completedAt: `2026-10-09T00:00:${String(index + 20).padStart(2, '0')}.000Z` }));
  const source: CodexSessionSource = { listSessions: async () => [summary],
    session: async () => ({ ...summary, turns: turns.map((turn) => ({ ...turn })) }) };
  const service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: source });
  const assignments = runIds.map((runId, index) => ({ runId, conversationId: conversationIds[index], codexTurnId: turnIds[index] }));
  try {
    const diskBefore = await fs.readFile(file, 'utf8');
    const memoryBefore = structuredClone((await service.dashboard()).runs);
    const rejectWithoutChanges = async (input: typeof assignments, message: RegExp) => {
      await assert.rejects(service.migrateConversationIds(input), message);
      assert.equal(await fs.readFile(file, 'utf8'), diskBefore);
      assert.deepEqual((await service.dashboard()).runs, memoryBefore);
    };

    await rejectWithoutChanges([assignments[0]], /全部已保存运行|映射不完整/);
    await rejectWithoutChanges([assignments[0], assignments[0]], /重复运行/);
    await rejectWithoutChanges([assignments[0], { ...assignments[1], codexTurnId: turnIds[0] }], /重复.*轮次|轮次.*重复/);

    turns[1].userMessage = '另一条消息';
    await rejectWithoutChanges(assignments, /轮次.*无法核对/);
    turns[1].userMessage = '分析迁移';

    turns[1].completedAt = null;
    await rejectWithoutChanges(assignments, /轮次.*未完成|已完成.*轮次|轮次.*无法核对/);
    delete turns[1].completedAt;
    await rejectWithoutChanges(assignments, /轮次.*未完成|已完成.*轮次|轮次.*无法核对/);
    turns[1].completedAt = turns[1].updatedAt;

    const blockedTemporary = `${file}.${process.pid}.tmp`;
    await fs.mkdir(blockedTemporary);
    try { await rejectWithoutChanges(assignments, /EISDIR|directory/); }
    finally { await fs.rmdir(blockedTemporary); }

    assert.deepEqual(await service.migrateConversationIds(assignments), { updated: 2 });
    const migrated = (await service.dashboard()).runs;
    assert.deepEqual(migrated.map((run) => run.conversationId), conversationIds);
    assert.deepEqual(migrated.map((run) => run.codexTurnId), turnIds);
    assert.ok(migrated.every((run) => run.requiresIsolation));
    assert.deepEqual((JSON.parse(await fs.readFile(file, 'utf8')) as AgentRun[])
      .map((run) => [run.conversationId, run.codexTurnId, run.requiresIsolation]),
    conversationIds.map((id, index) => [id, turnIds[index], true]));
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('最新消息取消时从本组已验证完成轮次预分叉，续聊不重发取消的消息', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-cancelled-isolation-test-'));
  const repository = path.join(directory, 'repository');
  const prepared = path.join(directory, 'prepared');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), 'initial\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/cancelled', prepared, 'main']);
  const actualRepository = await fs.realpath(repository);
  const actualPrepared = await fs.realpath(prepared);
  const headSha = (await exec('git', ['-C', repository, 'rev-parse', 'HEAD'])).stdout.trim();
  const oldSessionId = '11111111-1111-1111-1111-111111111111';
  const conversationId = '22222222-2222-2222-2222-222222222222';
  const otherConversationId = '33333333-3333-3333-3333-333333333333';
  const anchorId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const cancelledId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const anchorTurnId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  const newSessionId = '99999999-9999-9999-9999-999999999999';
  const base: AgentRun = { id: anchorId, conversationId, queueRootId: anchorId, provider: 'codex', mode: 'agent',
    accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high', objective: '已完成的旧消息',
    workspacePath: actualRepository, branch: 'main', headSha, status: 'completed', sessionId: oldSessionId,
    codexTurnId: anchorTurnId, pid: null, result: '旧回复', error: '', events: [], requiresIsolation: true,
    createdAt: '2026-10-09T00:00:00.000Z', updatedAt: '2026-10-09T00:00:30.000Z' };
  const cancelled: AgentRun = { ...base, id: cancelledId, queueRootId: anchorId, objective: '已取消的消息',
    status: 'cancelled', codexTurnId: undefined, result: '', error: '',
    events: [
      { id: 'queued', type: 'lifecycle', message: '消息已加入当前会话队列，正在等待上一轮完成',
        createdAt: '2026-10-09T00:03:01.000Z' },
      { id: 'cancelled', type: 'lifecycle', message: '已取消排队中的 Agent',
        createdAt: '2026-10-09T00:03:02.000Z' },
    ],
    createdAt: '2026-10-09T00:03:00.000Z', updatedAt: '2026-10-09T00:03:30.000Z' };
  const other: AgentRun = { ...base, id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    conversationId: otherConversationId, queueRootId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    codexTurnId: 'ffffffff-ffff-ffff-ffff-ffffffffffff', objective: '另一组旧消息',
    createdAt: '2026-10-09T00:01:00.000Z', updatedAt: '2026-10-09T00:01:30.000Z' };
  const unverified: AgentRun = { ...base, id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
    objective: '较新的未核对完成消息', codexTurnId: undefined,
    createdAt: '2026-10-09T00:02:00.000Z', updatedAt: '2026-10-09T00:02:30.000Z' };
  const file = path.join(directory, 'agent-runs.json');
  const forks: { sessionId: string; lastTurnId: string; workspacePath: string }[] = [];
  const executions: { objective: string; resumeSessionId: string; workspacePath: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    executions.push({ objective: context.run.objective, resumeSessionId: context.resumeSessionId || '',
      workspacePath: context.run.workspacePath });
    await context.onSession(context.resumeSessionId || 'unexpected');
    await context.onTurn?.('12345678-1234-1234-1234-123456789abc');
    return '新回复';
  } };
  const createService = (nativeRuns: AgentRun[] = [base, other]) => createAgentRuntimeService(directory, { adapters: [adapter],
    codexSessionSource: codexSourceFromRuns(oldSessionId, nativeRuns),
    forkCodexThread: async (_binary, input) => {
      forks.push({ sessionId: input.sessionId, lastTurnId: input.lastTurnId, workspacePath: input.workspacePath });
      return newSessionId;
    } });
  try {
    const unsafeCases: { runs: AgentRun[]; error: RegExp }[] = [
      { runs: [base, unverified, cancelled, other], error: /无法核对物理轮次|缺少可验证的最新已完成 Codex 轮次/ },
      { runs: [base, { ...unverified, status: 'failed', error: '执行失败', events: [
        { id: 'started', type: 'lifecycle', message: '已进入执行器', createdAt: unverified.createdAt },
      ] }, cancelled, other], error: /无法核对物理轮次|可能进入执行器|缺少可核对的 Codex 轮次/ },
      { runs: [base, { ...cancelled, codexTurnId: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        events: [{ id: 'started', type: 'lifecycle', message: '已进入执行器', createdAt: cancelled.createdAt }] }, other],
      error: /无法核对物理轮次|可能进入执行器/ },
    ];
    for (const unsafe of unsafeCases) {
      await fs.writeFile(file, JSON.stringify(unsafe.runs));
      const blocked = await createService();
      try {
        await assert.rejects(blocked.prepareConversationIsolation(conversationId, prepared), unsafe.error);
        assert.deepEqual(forks, []);
      } finally { await blocked.close(); }
    }

    const historicalFailure: AgentRun = { ...base, id: '77777777-7777-7777-7777-777777777777',
      status: 'failed', codexTurnId: undefined, objective: '旧失败消息', result: '', error: '历史执行失败',
      events: [{ id: 'historical-error', type: 'diagnostic', message: '历史执行失败',
        createdAt: '2026-10-08T00:00:30.000Z' }], changedFiles: [],
      createdAt: '2026-10-08T00:00:00.000Z', updatedAt: '2026-10-08T00:00:30.000Z' };
    const historicalFailedTurn: AgentRun = { ...historicalFailure, id: '88888888-8888-8888-8888-888888888888',
      codexTurnId: '99999999-1111-1111-1111-111111111111', objective: '较早且原生已结束的失败轮次' };
    const historicalCompleted: AgentRun = { ...historicalFailure, id: '99999999-2222-2222-2222-222222222222',
      status: 'completed', error: '', objective: '旧已完成但未记录轮次',
      createdAt: '2026-10-08T01:00:00.000Z', updatedAt: '2026-10-08T01:00:30.000Z' };
    const nativeHistoricalCompleted = { ...historicalCompleted, codexTurnId: '99999999-3333-3333-3333-333333333333' };
    await fs.writeFile(file, JSON.stringify([base, cancelled, other, historicalFailure, historicalFailedTurn, historicalCompleted]));
    const service = await createService([historicalFailedTurn, nativeHistoricalCompleted, base, other]);
    try {
      const isolation = await service.prepareConversationIsolation(conversationId, prepared);
      assert.equal(isolation.sourceRunId, anchorId);
      assert.equal(isolation.continuation.forkSourceRunId, anchorId);
      assert.equal(isolation.continuation.forkSourceTurnId, anchorTurnId);
      assert.equal(isolation.continuation.sessionId, newSessionId);
      assert.deepEqual(forks, [{ sessionId: oldSessionId, lastTurnId: anchorTurnId, workspacePath: actualPrepared }]);
      assert.deepEqual(executions, []);
      const before = JSON.parse(await fs.readFile(file, 'utf8')) as AgentRun[];
      assert.equal(before.find((run) => run.id === cancelledId)?.continuation?.sessionId, newSessionId);
      assert.equal(before.find((run) => run.id === anchorId)?.continuation, undefined);

      const resumed = await service.resume(cancelledId, '新的问题');
      for (let attempt = 0; attempt < 50 && !executions.length; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(resumed.parentRunId, cancelledId);
      assert.equal(resumed.conversationId, conversationId);
      assert.deepEqual(executions, [{ objective: '新的问题', resumeSessionId: newSessionId, workspacePath: actualPrepared }]);
      const oldCancelled = (await service.dashboard()).runs.find((run) => run.id === cancelledId);
      assert.equal(oldCancelled?.objective, '已取消的消息');
      assert.equal(oldCancelled?.status, 'cancelled');
      assert.equal(oldCancelled?.error, '');
      assert.deepEqual(oldCancelled?.events, cancelled.events);
    } finally { await service.close(); }
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('队列乱序完成时按原生最后物理轮次分叉，后续未知或未完成轮次阻止分叉', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-out-of-order-fork-test-'));
  const repository = path.join(directory, 'repository');
  const prepared = path.join(directory, 'prepared');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), 'initial\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/out-of-order', prepared, 'main']);
  const actualRepository = await fs.realpath(repository);
  const actualPrepared = await fs.realpath(prepared);
  const headSha = (await exec('git', ['-C', repository, 'rev-parse', 'HEAD'])).stdout.trim();
  const sessionId = '11111111-1111-1111-1111-111111111111';
  const conversationId = '22222222-2222-2222-2222-222222222222';
  const earlyRunId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const lateRunId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const earlyTurnId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  const lateTurnId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const early: AgentRun = { id: earlyRunId, conversationId, queueRootId: earlyRunId, provider: 'codex',
    mode: 'agent', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high', objective: '先创建后完成',
    workspacePath: actualRepository, branch: 'main', headSha, status: 'completed', sessionId,
    codexTurnId: earlyTurnId, pid: null, result: '先创建的结果', error: '', events: [], requiresIsolation: true,
    createdAt: '2026-10-09T00:00:00.000Z', updatedAt: '2026-10-09T00:03:00.000Z' };
  const late: AgentRun = { ...early, id: lateRunId, parentRunId: earlyRunId, objective: '后创建先完成',
    codexTurnId: lateTurnId, result: '后创建的结果', createdAt: '2026-10-09T00:01:00.000Z',
    updatedAt: '2026-10-09T00:02:00.000Z' };
  const file = path.join(directory, 'agent-runs.json');
  await fs.writeFile(file, JSON.stringify([early, late]));
  const nativeDetail = await codexSourceFromRuns(sessionId, [late, early]).session(sessionId);
  let nativeTurns = nativeDetail.turns;
  const source: CodexSessionSource = { listSessions: async () => [],
    session: async () => ({ ...nativeDetail, turns: nativeTurns.map((turn) => ({ ...turn })) }) };
  const forks: { sessionId: string; lastTurnId: string; workspacePath: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], codexSessionSource: source,
    forkCodexThread: async (_binary, input) => {
      forks.push({ sessionId: input.sessionId, lastTurnId: input.lastTurnId, workspacePath: input.workspacePath });
      return '99999999-9999-9999-9999-999999999999';
    } });
  try {
    const diskBefore = await fs.readFile(file, 'utf8');
    const unknown: CodexSessionTurn = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', userMessage: '未知的后续消息',
      agentMessage: '未知回复', createdAt: '2026-10-09T00:04:00.000Z', updatedAt: '2026-10-09T00:04:20.000Z',
      completedAt: '2026-10-09T00:04:20.000Z' };
    for (const extra of [unknown, { ...unknown, id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', completedAt: null }]) {
      nativeTurns = [...nativeDetail.turns, extra];
      await assert.rejects(service.prepareConversationIsolation(conversationId, prepared), /未归属或未完成/);
      assert.deepEqual(forks, []);
      assert.equal(await fs.readFile(file, 'utf8'), diskBefore);
    }

    nativeTurns = nativeDetail.turns;
    const isolation = await service.prepareConversationIsolation(conversationId, prepared);
    assert.equal(isolation.sourceRunId, earlyRunId);
    assert.equal(isolation.continuation.forkSourceRunId, earlyRunId);
    assert.equal(isolation.continuation.forkSourceTurnId, earlyTurnId);
    assert.deepEqual(forks, [{ sessionId, lastTurnId: earlyTurnId, workspacePath: actualPrepared }]);
    const saved = JSON.parse(await fs.readFile(file, 'utf8')) as AgentRun[];
    assert.equal(saved.find((run) => run.id === earlyRunId)?.continuation?.forkSourceRunId, earlyRunId);
    assert.equal(saved.find((run) => run.id === lateRunId)?.continuation, undefined);
    await assert.rejects(service.resume(lateRunId, '不能续接较早完成的轮次'), /旧 Codex 线程/);
    const resumed = await service.resume(earlyRunId, '从物理尾轮继续');
    assert.equal(resumed.parentRunId, earlyRunId);
    assert.equal(resumed.workspacePath, actualPrepared);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('显式会话预分叉不生成用户轮次，旧记录保留原路径，后续只使用各自新线程与工作区', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-prepared-isolation-test-'));
  const repository = path.join(directory, 'repository');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), 'initial\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  const [firstWorkspace, secondWorkspace] = ['first', 'second'].map((name) => path.join(directory, name));
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/first', firstWorkspace, 'main']);
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/second', secondWorkspace, 'main']);
  const [actualRepository, actualFirstWorkspace, actualSecondWorkspace] = await Promise.all(
    [repository, firstWorkspace, secondWorkspace].map((item) => fs.realpath(item)));
  await fs.writeFile(path.join(repository, 'README.md'), 'dirty source\n');
  const headSha = (await exec('git', ['-C', repository, 'rev-parse', 'HEAD'])).stdout.trim();
  const oldSessionId = '11111111-1111-1111-1111-111111111111';
  const runIds = ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'];
  const conversationIds = ['cccccccc-cccc-cccc-cccc-cccccccccccc', 'dddddddd-dddd-dddd-dddd-dddddddddddd'];
  const turnIds = ['eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'ffffffff-ffff-ffff-ffff-ffffffffffff'];
  const stored: AgentRun[] = runIds.map((id, index) => ({ id, conversationId: conversationIds[index], queueRootId: id,
    provider: 'codex', mode: 'agent', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: `旧消息 ${index}`, workspacePath: actualRepository, branch: 'main', headSha, status: 'completed',
    sessionId: oldSessionId, codexTurnId: turnIds[index], pid: null, result: '完成', error: '', events: [],
    createdAt: new Date(Date.parse('2026-10-09T00:00:00Z') + index * 1000).toISOString(),
    updatedAt: new Date(Date.parse('2026-10-09T00:00:30Z') + index * 1000).toISOString() }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const forks: { sessionId: string; lastTurnId: string; workspacePath: string }[] = [];
  const executions: { sessionId: string; workspacePath: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    executions.push({ sessionId: context.resumeSessionId || '', workspacePath: context.run.workspacePath });
    await context.onSession(context.resumeSessionId || 'unexpected');
    await context.onTurn?.('12345678-1234-1234-1234-123456789abc');
    return '新线程续聊完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter],
    codexSessionSource: codexSourceFromRuns(oldSessionId, stored),
    forkCodexThread: async (_binary, input) => {
      forks.push({ sessionId: input.sessionId, lastTurnId: input.lastTurnId, workspacePath: input.workspacePath });
      return input.lastTurnId === turnIds[0] ? '11111111-2222-3333-4444-555555555555' : '66666666-7777-8888-9999-aaaaaaaaaaaa';
    } });
  try {
    await assert.rejects(service.prepareConversationIsolation(conversationIds[0]), /未提交或未跟踪/);
    assert.deepEqual(forks, []);
    await assert.rejects(service.prepareConversationIsolation(conversationIds[0], firstWorkspace), /文件清单不一致/);
    await fs.writeFile(path.join(firstWorkspace, 'README.md'), 'wrong snapshot\n');
    await assert.rejects(service.prepareConversationIsolation(conversationIds[0], firstWorkspace), /快照.*不一致/);
    await fs.copyFile(path.join(repository, 'README.md'), path.join(firstWorkspace, 'README.md'));
    await fs.copyFile(path.join(repository, 'README.md'), path.join(secondWorkspace, 'README.md'));
    await fs.writeFile(path.join(repository, 'draft.txt'), 'untracked snapshot\n');
    await assert.rejects(service.prepareConversationIsolation(conversationIds[0], firstWorkspace), /文件清单不一致/);
    await fs.copyFile(path.join(repository, 'draft.txt'), path.join(firstWorkspace, 'draft.txt'));
    await fs.copyFile(path.join(repository, 'draft.txt'), path.join(secondWorkspace, 'draft.txt'));
    const first = await service.prepareConversationIsolation(conversationIds[0], firstWorkspace);
    const second = await service.prepareConversationIsolation(conversationIds[1], secondWorkspace);
    assert.deepEqual(forks, [
      { sessionId: oldSessionId, lastTurnId: turnIds[0], workspacePath: actualFirstWorkspace },
      { sessionId: oldSessionId, lastTurnId: turnIds[1], workspacePath: actualSecondWorkspace },
    ]);
    assert.deepEqual(executions, []);
    assert.equal(first.continuation.workspacePath, actualFirstWorkspace);
    assert.equal(second.continuation.workspacePath, actualSecondWorkspace);
    const before = (await service.dashboard()).runs;
    assert.ok(before.every((run) => run.workspacePath === actualRepository && run.sessionId === oldSessionId));
    const resumed = await service.resume(runIds[0], '第一组续聊');
    const resumedSecond = await service.resume(runIds[1], '第二组续聊');
    for (let attempt = 0; attempt < 50 && executions.length < 2; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(executions, [
      { sessionId: first.continuation.sessionId, workspacePath: actualFirstWorkspace },
      { sessionId: second.continuation.sessionId, workspacePath: actualSecondWorkspace },
    ]);
    assert.equal(resumed.conversationId, conversationIds[0]);
    assert.equal(resumedSecond.conversationId, conversationIds[1]);
    assert.equal(resumed.queueRootId, resumed.id);
    assert.equal(resumedSecond.queueRootId, resumedSecond.id);
    assert.notEqual(resumed.queueRootId, resumedSecond.queueRootId);
    await assert.rejects(service.resume(runIds[0], '旧消息不能回流'), /旧 Codex 线程/);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('一支预分叉后另一支发送仍从自身历史轮次分叉，不续写共享旧线程', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-partial-isolation-test-'));
  const repository = path.join(directory, 'repository');
  const prepared = path.join(directory, 'prepared');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(repository, 'README.md'), 'initial\n');
  await exec('git', ['-C', repository, 'add', 'README.md']);
  await exec('git', ['-C', repository, 'commit', '-m', 'initial']);
  await exec('git', ['-C', repository, 'worktree', 'add', '-b', 'feature/prepared', prepared, 'main']);
  const actualRepository = await fs.realpath(repository);
  const headSha = (await exec('git', ['-C', repository, 'rev-parse', 'HEAD'])).stdout.trim();
  const oldSessionId = '11111111-1111-1111-1111-111111111111';
  const runIds = ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'];
  const conversationIds = ['cccccccc-cccc-cccc-cccc-cccccccccccc', 'dddddddd-dddd-dddd-dddd-dddddddddddd'];
  const turnIds = ['eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'ffffffff-ffff-ffff-ffff-ffffffffffff'];
  const stored: AgentRun[] = runIds.map((id, index) => ({ id, conversationId: conversationIds[index], queueRootId: id,
    provider: 'codex', mode: 'ask', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: `旧消息 ${index}`, workspacePath: actualRepository, branch: 'main', headSha, status: 'completed',
    sessionId: oldSessionId, codexTurnId: turnIds[index], pid: null, result: '完成', error: '', events: [],
    createdAt: new Date(Date.parse('2026-10-09T00:00:00Z') + index * 1000).toISOString(),
    updatedAt: new Date(Date.parse('2026-10-09T00:00:30Z') + index * 1000).toISOString() }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const executions: { forkSessionId: string; forkLastTurnId: string; resumeSessionId: string; workspacePath: string }[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    executions.push({ forkSessionId: context.forkSessionId || '', forkLastTurnId: context.forkLastTurnId || '',
      resumeSessionId: context.resumeSessionId || '', workspacePath: context.run.workspacePath });
    await context.onSession('33333333-3333-3333-3333-333333333333');
    await context.onTurn?.('44444444-4444-4444-4444-444444444444');
    return '完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter],
    codexSessionSource: codexSourceFromRuns(oldSessionId, stored),
    forkCodexThread: async () => '22222222-2222-2222-2222-222222222222' });
  try {
    await service.prepareConversationIsolation(conversationIds[0], prepared);
    const resumed = await service.resume(runIds[1], '另一支继续');
    for (let attempt = 0; attempt < 50 && !executions.length; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(resumed.conversationId, conversationIds[1]);
    assert.equal(resumed.queueRootId, resumed.id);
    assert.equal(executions[0].forkSessionId, oldSessionId);
    assert.equal(executions[0].forkLastTurnId, turnIds[1]);
    assert.equal(executions[0].resumeSessionId, '');
    assert.equal(executions[0].workspacePath, actualRepository);
    assert.equal(resumed.conversationProjectBindings?.[0].readOnly, true);
    assert.equal(resumed.branch, 'main');
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('已关联的历史 Codex 会话可按原 session id 续接并保留来源关系', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-history-resume-test-'));
  const session: CodexSessionSummary = { id: '77777777-7777-7777-7777-777777777777', title: '历史任务', preview: '历史回答',
    workspacePath: '/repo', branch: 'feature/test', headSha: 'abc', model: 'test-model', reasoningEffort: 'high', archived: false,
    createdAt: '2026-09-16T00:00:00.000Z', updatedAt: '2026-09-16T00:01:00.000Z' };
  const imported: AgentRun = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', provider: 'codex', mode: 'agent',
    accessMode: 'workspace', model: session.model, reasoningEffort: session.reasoningEffort, objective: '已导入的历史任务',
    workspacePath: session.workspacePath, branch: session.branch, headSha: session.headSha, status: 'completed',
    sessionId: session.id, originSessionId: session.id, pid: null, result: '已接入工作台', error: '', events: [],
    createdAt: session.createdAt, updatedAt: session.updatedAt };
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([imported]));
  const source: CodexSessionSource = { listSessions: async () => [session], session: async () => ({ ...session, turns: [] }) };
  const resumedIds: string[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    resumedIds.push(context.resumeSessionId || '');
    context.onSession(context.resumeSessionId || 'unexpected-session');
    return '续接完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace, codexSessionSource: source });
  try {
    await service.syncCodexSessions();
    const first = await service.resume(imported.id, '继续处理', 'test-model', 'high', [], 'workspace', 'append', 'default');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(resumedIds[0], session.id);
    assert.equal(first.originSessionId, session.id);
    assert.equal(first.sessionId, session.id);
    assert.equal(first.mode, 'agent');
    assert.equal(first.serviceTier, 'default');
    const second = await service.resume(first.id, '再次继续', 'second-model', 'high');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(second.parentRunId, first.id);
    assert.equal(second.serviceTier, 'default');
    assert.equal(second.originSessionId, session.id);
    assert.equal(resumedIds[1], session.id);
    assert.deepEqual(await service.removeConversation(first.id), { deleted: 3 });
    assert.deepEqual((await service.dashboard()).codexSessions, []);
    assert.equal((await service.dashboard()).codexSync.hidden, 1);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('工具执行标记不随199条事件截断丢失，重载保留true/false且历史未知不变', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tool-evidence-test-'));
  const now = new Date().toISOString();
  const legacy: AgentRun = { id: 'legacy-unknown-tools', provider: 'cursor', mode: 'ask', accessMode: 'workspace',
    model: '', reasoningEffort: '', objective: '历史未知工具状态', ...workspace, status: 'completed', sessionId: 'legacy-session',
    pid: null, result: '旧结果', error: '', events: [], createdAt: now, updatedAt: now };
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([legacy]));
  const initialFlags: (boolean | undefined)[] = [];
  const adapter: AgentRuntimeAdapter = { id: 'cursor', health: async () => health('cursor'), execute: async context => {
    initialFlags.push(context.run.toolExecutionStarted);
    await context.onSession(`session-${context.run.id}`);
    if (context.run.objective === '调用工具后继续输出') context.onEvent('tool', '第一次工具调用');
    for (let index = 0; index < 230; index++) context.onEvent('lifecycle', `后续消息 ${index}`);
    return '完成';
  } };
  const options = { adapters: [adapter], resolveWorkspace: async () => workspace };
  const service = await createAgentRuntimeService(directory, options);
  let reopened: Awaited<ReturnType<typeof createAgentRuntimeService>> | undefined;
  try {
    const withTool = await service.start({ provider: 'cursor', mode: 'ask', model: '', objective: '调用工具后继续输出', workspacePath: '/selected' });
    for (let attempt = 0; attempt < 100 && !withTool.resultReady; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(withTool.resultReady, true);
    assert.equal(withTool.events.length, 199);
    assert.equal(withTool.events.some(event => event.type === 'tool'), false);
    assert.equal(withTool.toolExecutionStarted, true);
    const withoutTool = await service.start({ provider: 'cursor', mode: 'ask', model: '', objective: '仅文本', workspacePath: '/selected' });
    for (let attempt = 0; attempt < 100 && !withoutTool.resultReady; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(withoutTool.resultReady, true);
    assert.deepEqual(initialFlags, [false, false]);
    assert.equal(withoutTool.toolExecutionStarted, false);
    assert.equal(service.getRun(legacy.id)?.toolExecutionStarted, undefined);
    await service.close();
    reopened = await createAgentRuntimeService(directory, options);
    assert.equal(reopened.getRun(withTool.id)?.toolExecutionStarted, true);
    assert.equal(reopened.getRun(withoutTool.id)?.toolExecutionStarted, false);
    assert.equal(reopened.getRun(legacy.id)?.toolExecutionStarted, undefined);
  } finally { await reopened?.close(); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 运行变化会通知已订阅的实时客户端，取消订阅后停止通知', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-subscribe-test-'));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    context.onPid(404);
    context.onSession('codex-session-live');
    context.onEvent('message', '实时结果');
    return '执行完成';
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  const revisions: number[] = [];
  const unsubscribe = service.subscribe((revision) => revisions.push(revision));
  try {
    await service.start({ provider: 'codex', mode: 'ask', model: '', objective: '验证实时更新', workspacePath: '/selected' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(revisions.length >= 4);
    assert.deepEqual(revisions, [...revisions].sort((left, right) => left - right));
    unsubscribe();
    const received = revisions.length;
    await service.start({ provider: 'codex', mode: 'ask', model: '', objective: '取消订阅后的运行', workspacePath: '/selected' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(revisions.length, received);
  } finally { unsubscribe(); await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('删除进行中的会话先取消全部续聊排队并等待退出，不影响其他运行或复活记录', { timeout: 10000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-delete-running-test-'));
  const executions: string[] = [];
  const finishes = new Map<string, () => void>();
  const aborted = new Set<string>();
  let onFirstStarted!: () => void, onOtherStarted!: () => void, onStopped!: () => void;
  const firstStarted = new Promise<void>(resolve => { onFirstStarted = resolve; });
  const otherStarted = new Promise<void>(resolve => { onOtherStarted = resolve; });
  const stopped = new Promise<void>(resolve => { onStopped = resolve; });
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async context => {
    executions.push(context.run.id);
    context.onSession(`session-${context.run.id}`);
    const completion = new Promise<string>(resolve => { finishes.set(context.run.id, () => {
      context.onOutput?.('退出前的最后一次输出');
      resolve('执行收尾完成');
    }); });
    context.signal.addEventListener('abort', () => { aborted.add(context.run.id); onStopped(); }, { once: true });
    if (context.run.objective === '待删除') onFirstStarted(); else onOtherStarted();
    return completion;
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const first = await service.start({ provider: 'codex', mode: 'ask', model: '', objective: '待删除', workspacePath: '/selected' });
    await firstStarted;
    const second = await service.resume(first.id, '第二条');
    const third = await service.resume(second.id, '第三条');
    assert.equal(second.status, 'queued');
    assert.equal(third.status, 'queued');
    const other = await service.start({ provider: 'codex', mode: 'ask', model: '', objective: '保留会话', workspacePath: '/selected' });
    await otherStarted;
    let removed = false;
    const removal = service.removeConversation(third.id).then(result => { removed = true; return result; });
    await stopped;
    assert.equal(removed, false);
    assert.deepEqual([...aborted], [first.id]);
    assert.equal(second.status, 'cancelled');
    assert.equal(third.status, 'cancelled');
    assert.ok((await service.dashboard()).runs.some(run => run.id === first.id));
    finishes.get(first.id)!();
    assert.deepEqual(await removal, { deleted: 3 });
    const dashboard = await service.dashboard();
    assert.deepEqual(executions, [first.id, other.id]);
    assert.deepEqual(dashboard.runs.map(run => run.id), [other.id]);
    assert.equal(dashboard.runs[0].status, 'running');
    assert.deepEqual(dashboard.activeWorkspaceLocks.map(lock => lock.runId), [other.id]);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(directory, 'agent-runs.json'), 'utf8')).map((run: AgentRun) => run.id), [other.id]);
    await assert.rejects(service.resume(first.id, '删除后的续聊'), /找不到/);
  } finally {
    for (const finish of finishes.values()) finish();
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('删除一条排队续聊会阻止其执行，并让后续消息接回上一轮', { timeout: 10000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-delete-queued-run-test-'));
  const executions: string[] = [];
  const finishes = new Map<string, (value: string) => void>();
  const removedAttachments: string[][] = [];
  let firstStarted!: () => void, thirdStarted!: () => void;
  const firstRunning = new Promise<void>((resolve) => { firstStarted = resolve; });
  const thirdRunning = new Promise<void>((resolve) => { thirdStarted = resolve; });
  const attachment = { id: '11111111-1111-1111-1111-111111111111', name: '待删除.png', mimeType: 'image/png' as const,
    size: 128, url: '/api/agent-runtimes/attachments/11111111-1111-1111-1111-111111111111' };
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async (context) => {
    executions.push(context.run.id);
    context.onSession('codex-delete-queued-session');
    if (executions.length === 1) firstStarted();
    else thirdStarted();
    return new Promise<string>((resolve) => { finishes.set(context.run.id, resolve); });
  } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace,
    resolveAttachments: async () => [{ attachment, filePath: '/private/queued-image.png' }],
    removeAttachments: async (ids) => { removedAttachments.push(ids); } });
  try {
    const first = await service.start({ provider: 'codex', mode: 'ask', model: 'test-model', objective: '第一条', workspacePath: '/selected' });
    await firstRunning;
    const second = await service.resume(first.id, '删除这条', undefined, undefined, [attachment.id]);
    const third = await service.resume(second.id, '保留这条');
    assert.equal(second.status, 'queued');
    assert.equal(third.status, 'queued');
    assert.deepEqual(await service.removeQueuedRun(second.id), { deleted: true });
    const afterDelete = await service.dashboard();
    assert.equal(afterDelete.runs.some((run) => run.id === second.id), false);
    assert.equal(afterDelete.runs.find((run) => run.id === third.id)?.parentRunId, first.id);
    assert.deepEqual(removedAttachments, [[attachment.id]]);
    await assert.rejects(service.removeQueuedRun(first.id), /只有排队中的续聊消息/);
    finishes.get(first.id)!('第一条完成');
    await thirdRunning;
    assert.deepEqual(executions, [first.id, third.id]);
    finishes.get(third.id)!('第三条完成');
  } finally {
    for (const finish of finishes.values()) finish('测试收尾');
    await service.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('删除会话会清理根运行和全部续接运行，不影响其他会话', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-delete-test-'));
  const stored = [
    { id: 'root', provider: 'codex', mode: 'agent', model: 'test-model', objective: '根会话', createdAt: '2026-09-16T00:00:00.000Z' },
    { id: 'child', parentRunId: 'root', provider: 'codex', mode: 'agent', model: 'test-model', objective: '续聊', createdAt: '2026-09-16T00:01:00.000Z' },
    { id: 'other', provider: 'codex', mode: 'ask', model: '', objective: '其他会话', createdAt: '2026-09-16T00:02:00.000Z' },
  ].map((run) => ({ ...run, workspacePath: workspace.workspacePath, branch: workspace.branch, headSha: workspace.headSha,
    status: 'completed', sessionId: run.id === 'other' ? 'other-codex-session' : 'codex-session-1234',
    pid: null, result: '', error: '', events: [], updatedAt: run.createdAt }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    assert.deepEqual(await service.removeConversation('child'), { deleted: 2 });
    assert.deepEqual((await service.dashboard()).runs.map((run) => run.id), ['other']);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('删除已隔离会话不会隐藏仍共享的旧线程，独占的新线程同步后也不复活', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-delete-isolated-test-'));
  const oldSessionId = '11111111-1111-1111-1111-111111111111';
  const newSessionId = '22222222-2222-2222-2222-222222222222';
  const conversationIds = ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'];
  const stored: AgentRun[] = conversationIds.map((conversationId, index) => ({
    id: index ? 'dddddddd-dddd-dddd-dddd-dddddddddddd' : 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    conversationId, provider: 'codex', mode: 'ask', accessMode: 'workspace', model: 'test-model', reasoningEffort: 'high',
    objective: `会话 ${index}`, workspacePath: workspace.workspacePath, branch: workspace.branch, headSha: workspace.headSha,
    status: 'completed', sessionId: oldSessionId, pid: null, result: '', error: '', events: [],
    ...(index ? {} : { continuation: { sessionId: newSessionId, workspacePath: '/isolated', branch: 'feature/isolated',
      headSha: workspace.headSha, sourceWorkspacePath: workspace.workspacePath, baseBranch: workspace.branch,
      isolatedWorkspace: true as const } }),
    createdAt: new Date(Date.parse('2026-10-09T00:00:00Z') + index * 1000).toISOString(),
    updatedAt: new Date(Date.parse('2026-10-09T00:00:00Z') + index * 1000).toISOString(),
  }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const sessions: CodexSessionSummary[] = [oldSessionId, newSessionId].map((id) => ({ id, title: id, preview: '',
    workspacePath: workspace.workspacePath, branch: workspace.branch, headSha: workspace.headSha,
    model: 'test-model', reasoningEffort: 'high', archived: false,
    createdAt: '2026-10-09T00:00:00Z', updatedAt: '2026-10-09T00:00:00Z' }));
  const source: CodexSessionSource = { listSessions: async () => sessions,
    session: async (id) => ({ ...sessions.find((item) => item.id === id)!, turns: [] }) };
  const service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: source,
    resolveWorkspace: async (workspacePath) => ({ ...workspace, workspacePath }) });
  try {
    await service.syncCodexSessions();
    assert.deepEqual((await service.dashboard()).codexSessions.map((session) => session.id), [oldSessionId, newSessionId]);
    assert.deepEqual(await service.removeConversation(conversationIds[0]), { deleted: 1 });
    await service.syncCodexSessions();
    assert.deepEqual((await service.dashboard()).codexSessions.map((session) => session.id), [oldSessionId]);
    assert.deepEqual(await service.removeConversation(conversationIds[1]), { deleted: 1 });
    await service.syncCodexSessions();
    assert.deepEqual((await service.dashboard()).codexSessions, []);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 同步仅保留已关联线程，启动清理旧摘要及孤立正文且重启不复活', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-codex-owned-sync-test-'));
  const ids = {
    session: '11111111-1111-1111-1111-111111111111', origin: '22222222-2222-2222-2222-222222222222',
    continuation: '33333333-3333-3333-3333-333333333333', personal: '44444444-4444-4444-4444-444444444444',
    orphan: '55555555-5555-5555-5555-555555555555', cursor: '66666666-6666-6666-6666-666666666666',
    archived: '77777777-7777-7777-7777-777777777777', hidden: '88888888-8888-8888-8888-888888888888',
    detailOnly: '99999999-9999-9999-9999-999999999999', cursorOrigin: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    cursorContinuation: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  };
  const sessions: CodexSessionSummary[] = Object.entries(ids).filter(([kind]) => kind !== 'detailOnly')
    .map(([kind, id]) => ({ id, title: kind === 'session' || kind === 'orphan'
      ? '你由 Delivery Workspace 以 Agent 模式调用。' : kind, preview: '测试预览',
      ...workspace, model: 'test-model', reasoningEffort: 'high', archived: kind === 'archived',
      createdAt: '2026-10-15T00:00:00.000Z', updatedAt: '2026-10-15T00:01:00.000Z' }));
  const base: AgentRun = { id: 'managed-run', provider: 'codex', mode: 'ask', accessMode: 'workspace',
    ...workspace, model: 'test-model', reasoningEffort: 'high', objective: '工作台任务', status: 'completed',
    sessionId: ids.session, pid: null, result: '已完成', error: '', events: [],
    createdAt: sessions[0].createdAt, updatedAt: sessions[0].updatedAt };
  const continuation = { sessionId: ids.continuation, workspacePath: '/isolated', sourceWorkspacePath: workspace.workspacePath,
    branch: 'feature/isolated', baseBranch: workspace.branch, headSha: 'def', isolatedWorkspace: true as const };
  const stored: AgentRun[] = [
    { ...base, originSessionId: ids.origin, continuation },
    { ...base, id: 'archived-run', sessionId: ids.archived },
    { ...base, id: 'hidden-run', sessionId: ids.hidden },
    { ...base, id: 'cursor-run', provider: 'cursor', sessionId: ids.cursor, originSessionId: ids.cursorOrigin,
      continuation: { ...continuation, sessionId: ids.cursorContinuation } },
  ];
  const oldDetails = Object.fromEntries([...sessions, { ...sessions[0], id: ids.detailOnly }].map(session => [session.id,
    { ...session, turns: [{ id: 'old-turn', userMessage: '旧缓存问题', agentMessage: '旧缓存回答',
      createdAt: session.createdAt, updatedAt: session.updatedAt }] }]));
  const cacheFile = path.join(directory, 'codex-sessions.json');
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  await fs.writeFile(path.join(directory, 'hidden-codex-sessions.json'), JSON.stringify([ids.hidden]));
  await fs.writeFile(cacheFile, JSON.stringify({ syncedAt: sessions[0].updatedAt, sessions, details: oldDetails }));
  const expected = [ids.session, ids.origin, ids.continuation].sort();
  let listReads = 0;
  const detailReads: string[] = [];
  const source: CodexSessionSource = { listSessions: async () => { listReads++; return sessions; }, session: async id => {
    detailReads.push(id);
    const session = sessions.find(item => item.id === id)!;
    return { ...session, turns: [{ id: 'new-turn', userMessage: '已关联会话问题', agentMessage: '已关联会话回答',
      createdAt: session.createdAt, updatedAt: session.updatedAt }] };
  } };
  let service: Awaited<ReturnType<typeof createAgentRuntimeService>> | undefined;
  try {
    service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: source });
    assert.deepEqual((await service.dashboard()).codexSessions.map(session => session.id).sort(), expected);
    assert.equal((await service.dashboard()).codexSync.total, expected.length);
    assert.equal(listReads, 0);
    assert.deepEqual(detailReads, []);
    const cleaned = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    assert.deepEqual(cleaned.sessions.map((session: CodexSessionSummary) => session.id).sort(), expected);
    assert.deepEqual(Object.keys(cleaned.details).sort(), expected);
    await assert.rejects(service.codexSession(ids.personal), /尚未同步/);
    await assert.rejects(service.codexSession(ids.detailOnly), /尚未同步/);
    for (const id of [ids.personal, ids.orphan, ids.cursor]) await assert.rejects(service.codexSession(id, true), /尚未同步/);
    await assert.rejects(service.codexSession(ids.hidden, true), /已从 Delivery Workspace 删除/);
    await assert.rejects(service.codexSession(ids.archived, true), /已归档/);
    assert.equal((await service.codexSession(ids.session, true)).turns[0].id, 'new-turn');
    assert.deepEqual(detailReads, [ids.archived, ids.session]);
    detailReads.length = 0;

    await service.syncCodexSessions();
    assert.equal(listReads, 1);
    assert.deepEqual(detailReads.sort(), expected);
    assert.deepEqual((await service.dashboard()).codexSessions.map(session => session.id).sort(), expected);
    assert.equal((await service.codexSession(ids.origin)).turns[0].agentMessage, '已关联会话回答');
    const synced = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    assert.deepEqual(synced.sessions.map((session: CodexSessionSummary) => session.id).sort(), expected);
    assert.deepEqual(Object.keys(synced.details).sort(), expected);
    await service.close();
    service = undefined;

    const unavailableSource: CodexSessionSource = {
      listSessions: async () => { throw new Error('重启不应扫描本机历史'); },
      session: async () => { throw new Error('重启不应重新读取正文'); },
    };
    service = await createAgentRuntimeService(directory, { adapters: [], codexSessionSource: unavailableSource });
    assert.deepEqual((await service.dashboard()).codexSessions.map(session => session.id).sort(), expected);
    assert.equal((await service.codexSession(ids.origin)).turns[0].agentMessage, '已关联会话回答');
    await assert.rejects(service.codexSession(ids.orphan), /尚未同步/);
    const restarted = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    assert.deepEqual(restarted.sessions.map((session: CodexSessionSummary) => session.id).sort(), expected);
    assert.deepEqual(Object.keys(restarted.details).sort(), expected);
  } finally { await service?.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 会话同步排除归档记录，重复执行且删除后不会再次出现', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-codex-sync-test-'));
  const sessions: CodexSessionSummary[] = [
    { id: '11111111-1111-1111-1111-111111111111', title: '当前会话', preview: '预览一', workspacePath: '/repo/one',
      branch: 'feature/one', headSha: 'abc', model: 'gpt-5.6-sol', reasoningEffort: 'high', archived: false,
      createdAt: '2026-09-16T00:00:00.000Z', updatedAt: '2026-09-16T01:00:00.000Z' },
    { id: '22222222-2222-2222-2222-222222222222', title: '归档会话', preview: '预览二', workspacePath: '/repo/two',
      branch: 'main', headSha: 'def', model: 'gpt-5.5', reasoningEffort: 'xhigh', archived: true,
      createdAt: '2026-09-15T00:00:00.000Z', updatedAt: '2026-09-15T01:00:00.000Z' },
  ];
  const stored: AgentRun[] = sessions.map((session) => ({ id: session.id, provider: 'codex', mode: 'ask',
    accessMode: 'workspace', model: session.model, reasoningEffort: session.reasoningEffort, objective: session.title,
    workspacePath: session.workspacePath, branch: session.branch, headSha: session.headSha, status: 'completed',
    sessionId: session.id, pid: null, result: session.preview, error: '', events: [],
    createdAt: session.createdAt, updatedAt: session.updatedAt }));
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify(stored));
  const source: CodexSessionSource = { listSessions: async () => sessions, session: async (id) => ({
    ...sessions.find((item) => item.id === id)!, turns: [{ id: 'turn-1', userMessage: '问题', agentMessage: '回答',
      createdAt: '2026-09-16T00:00:00.000Z', updatedAt: '2026-09-16T00:01:00.000Z' }],
  }) };
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], codexSessionSource: source });
  try {
    assert.deepEqual(await service.syncCodexSessions(), { syncedAt: (await service.dashboard()).codexSync.syncedAt, total: 1, hidden: 0 });
    await service.syncCodexSessions();
    assert.equal((await service.dashboard()).codexSessions.length, 1);
    await service.updateConversationTitle(sessions[0].id, '同步会话自定义标题');
    await service.syncCodexSessions();
    assert.equal((await service.dashboard()).conversationTitles[sessions[0].id], '同步会话自定义标题');
    assert.equal((await service.codexSession(sessions[0].id)).turns[0].agentMessage, '回答');
    assert.deepEqual(await service.removeCodexSession(sessions[0].id), { deleted: true });
    await service.syncCodexSessions();
    const dashboard = await service.dashboard();
    assert.deepEqual(dashboard.codexSessions.map((session) => session.id), []);
    assert.equal(dashboard.codexSync.hidden, 1);
    assert.equal(dashboard.conversationTitles[sessions[0].id], undefined);
  } finally { await service.close(); }
  const recovered = await createAgentRuntimeService(directory, { adapters: [adapter], codexSessionSource: source });
  try {
    await recovered.syncCodexSessions();
    assert.deepEqual((await recovered.dashboard()).codexSessions.map((session) => session.id), []);
  } finally { await recovered.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 会话同步会持久化完整对话并在服务重启后读取本地缓存', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-codex-detail-cache-test-'));
  const session: CodexSessionSummary = {
    id: '77777777-7777-7777-7777-777777777777', title: '完整会话', preview: '会话预览', workspacePath: '/repo/detail',
    branch: 'feature/detail', headSha: '789', model: 'gpt-5.6-sol', reasoningEffort: 'high', archived: false,
    createdAt: '2026-09-17T00:00:00.000Z', updatedAt: '2026-09-17T01:00:00.000Z',
  };
  const stored: AgentRun = { id: session.id, provider: 'codex', mode: 'ask', accessMode: 'workspace',
    model: session.model, reasoningEffort: session.reasoningEffort, objective: session.title,
    workspacePath: session.workspacePath, branch: session.branch, headSha: session.headSha, status: 'completed',
    sessionId: session.id, pid: null, result: session.preview, error: '', events: [],
    createdAt: session.createdAt, updatedAt: session.updatedAt };
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([stored]));
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => '' };
  const source: CodexSessionSource = { listSessions: async () => [session], session: async () => ({
    ...session,
    turns: [{ id: 'turn-1', userMessage: '同步完整问题', agentMessage: '同步完整回答',
      createdAt: '2026-09-17T00:00:00.000Z', updatedAt: '2026-09-17T00:01:00.000Z' }],
  }) };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], codexSessionSource: source });
  try { await service.syncCodexSessions(); } finally { await service.close(); }

  const unavailableSource: CodexSessionSource = {
    listSessions: async () => { throw new Error('重启后不应重新读取摘要'); },
    session: async () => { throw new Error('重启后不应重新读取对话源'); },
  };
  const recovered = await createAgentRuntimeService(directory, { adapters: [adapter], codexSessionSource: unavailableSource });
  try {
    const detail = await recovered.codexSession(session.id);
    assert.equal(detail.turns[0].userMessage, '同步完整问题');
    assert.equal(detail.turns[0].agentMessage, '同步完整回答');
  } finally { await recovered.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('Codex 会话源只同步未归档用户、CLI 和旧版会话，并按需读取最终回复', async () => {
  const codexHome = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-session-source-test-'));
  const state = path.join(codexHome, 'state_5.sqlite');
  const history = path.join(codexHome, 'thread_history_1.sqlite');
  const sessionId = '33333333-3333-3333-3333-333333333333';
  await exec('sqlite3', [state, `CREATE TABLE threads(id TEXT,title TEXT,preview TEXT,cwd TEXT,git_branch TEXT,git_sha TEXT,model TEXT,reasoning_effort TEXT,archived INTEGER,created_at_ms INTEGER,updated_at_ms INTEGER,source TEXT,thread_source TEXT);
    INSERT INTO threads VALUES('${sessionId}','会话标题','会话预览','/repo','feature/test','abc','gpt-5.6-sol','high',0,1789516800000,1789520400000,'vscode','user');
    INSERT INTO threads VALUES('44444444-4444-4444-4444-444444444444','内部任务','内部任务','/repo','','','gpt-5.6-sol','high',0,1789516800000,1789520500000,'{"subagent":{"other":"guardian"}}','subagent');
    INSERT INTO threads VALUES('55555555-5555-5555-5555-555555555555','审查任务','审查任务','/repo','','','gpt-5.6-sol','high',0,1789516800000,1789520600000,'vscode','guardian_review');
    INSERT INTO threads VALUES('66666666-6666-6666-6666-666666666666','归档会话','归档会话','/repo','','','gpt-5.6-sol','high',1,1789516800000,1789520700000,'vscode','user');`]);
  await exec('sqlite3', [history, `CREATE TABLE thread_turns(thread_id TEXT,turn_id TEXT,rollout_ordinal INTEGER,started_at INTEGER,completed_at INTEGER,first_user_item_id TEXT,final_agent_item_id TEXT);
    CREATE TABLE thread_items(thread_id TEXT,item_id TEXT,item_json TEXT);
    INSERT INTO thread_turns VALUES('${sessionId}','turn-1',1,1789516800,1789516860,'user-1','agent-1');
    INSERT INTO thread_items VALUES('${sessionId}','user-1','{"type":"userMessage","content":[{"type":"text","text":"用户问题"}]}');
    INSERT INTO thread_items VALUES('${sessionId}','agent-1','{"type":"agentMessage","text":"最终回答"}');`]);
  try {
    const source = createCodexSessionSource(codexHome);
    assert.deepEqual((await source.listSessions()).map((session) => session.id), [sessionId]);
    const detail = await source.session(sessionId);
    assert.equal(detail.turns[0].userMessage, '用户问题');
    assert.equal(detail.turns[0].agentMessage, '最终回答');
  } finally { await fs.rm(codexHome, { recursive: true, force: true }); }
});

test('服务重启把未完成运行标为 interrupted，绝不自动重复派发', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-recovery-test-'));
  const stored = { id: 'run-1', provider: 'codex', mode: 'plan', objective: '旧任务', workspacePath: workspace.workspacePath,
    branch: workspace.branch, headSha: workspace.headSha, status: 'running', sessionId: 'codex-session-9999', pid: 999,
    result: '', error: '', events: [], createdAt: '2026-09-16T00:00:00.000Z', updatedAt: '2026-09-16T00:01:00.000Z' } as unknown as AgentRun;
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([stored]));
  let executions = 0;
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'), execute: async () => { executions++; return ''; } };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter], resolveWorkspace: async () => workspace });
  try {
    const recovered = (await service.dashboard()).runs[0];
    assert.equal(recovered.status, 'interrupted');
    assert.equal(recovered.pid, null);
    assert.equal(recovered.model, '');
    assert.match(recovered.error, /未自动重复执行/);
    assert.equal(executions, 0);
    const resumed = await service.retry(recovered.id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(resumed.parentRunId, recovered.id);
    assert.equal((await service.dashboard()).runs.find((run) => run.id === resumed.id)?.status, 'completed');
    assert.equal(executions, 1);
  } finally { await service.close(); await fs.rm(directory, { recursive: true, force: true }); }
});

test('下载和桌面打开仅允许所属运行已登记的文件', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-download-file-test-'));
  const directory = path.join(root, 'data'), workspacePath = path.join(root, 'workspace');
  await fs.mkdir(workspacePath); await fs.mkdir(directory);
  const filename = '复测结果.xlsx', content = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 255]);
  await fs.writeFile(path.join(workspacePath, filename), content);
  await fs.writeFile(path.join(workspacePath, 'declared.xlsx'), content);
  await fs.writeFile(path.join(root, 'outside.txt'), 'outside');
  await fs.symlink(path.join(root, 'outside.txt'), path.join(workspacePath, 'linked.txt'));
  const external = path.join(root, 'generated.xlsx'); await fs.writeFile(external, content);
  const run = { id: 'download-run', provider: 'codex', mode: 'agent', accessMode: 'workspace', model: '', reasoningEffort: '', sessionId: '', pid: null, objective: '生成文件', workspacePath,
    branch: '', headSha: '', status: 'completed', result: '```delivery-report\n' + JSON.stringify({ taskResult: { output: { path: 'declared.xlsx' } } }) + '\n```', error: '', events: [],
    changedFiles: [{ path: filename, status: 'generated' }, { path: 'removed.xlsx', status: 'deleted' },
      { path: 'missing.xlsx', status: 'generated' }, { path: '../outside.txt', status: 'generated' },
      { path: 'linked.txt', status: 'generated' }, { path: external, status: 'generated' }],
    createdAt: '2026-10-30T00:00:00.000Z', updatedAt: '2026-10-30T00:00:00.000Z' } as AgentRun;
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([run]));
  const desktopActions: Array<{ path: string; reveal: boolean }> = [];
  const service = await createAgentRuntimeService(directory, { adapters: [],
    openLocalFile: async (path, reveal) => { desktopActions.push({ path, reveal }); } });
  try {
    const file = await service.downloadChangedFile(run.id, filename);
    assert.equal(file.name, filename); assert.equal(file.size, content.length);
    assert.deepEqual(await fs.readFile(file.path), content);
    assert.deepEqual(await fs.readFile((await service.downloadChangedFile(run.id, 'declared.xlsx')).path), content, '重启后可下载只在报告中声明的现有文件');
    assert.equal((await service.downloadChangedFile(run.id, external)).path, await fs.realpath(external));
    await assert.rejects(service.downloadChangedFile('other-run', filename), /找不到/);
    await assert.rejects(service.downloadChangedFile(run.id, path.join(root, 'outside.txt')), /不属于/);
    await assert.rejects(service.downloadChangedFile(run.id, '../outside.txt'), /超出/);
    await assert.rejects(service.downloadChangedFile(run.id, 'linked.txt'), /超出/);
    await assert.rejects(service.downloadChangedFile(run.id, 'removed.xlsx'), /已删除/);
    await assert.rejects(service.downloadChangedFile(run.id, 'missing.xlsx'), /不存在/);
    assert.deepEqual(await service.openChangedFileWithDefaultApp(run.id, filename), { opened: true, path: filename });
    assert.deepEqual(await service.revealChangedFile(run.id, filename), { revealed: true, path: filename });
    await assert.rejects(service.openChangedFileWithDefaultApp(run.id, 'missing.xlsx'), /不存在/);
    await assert.rejects(service.revealChangedFile(run.id, 'linked.txt'), /超出/);
    await assert.rejects(service.openChangedFileWithDefaultApp(run.id, path.join(root, 'outside.txt')), /不属于/);
    assert.deepEqual(desktopActions, [{ path: file.path, reveal: false }, { path: file.path, reveal: true }]);
  } finally { await service.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('浏览器仅打开本轮记录中的 HTML/SVG 文件', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-browser-file-test-'));
  const directory = path.join(root, 'data');
  const workspacePath = path.join(root, 'workspace');
  await fs.mkdir(path.join(workspacePath, 'outputs'), { recursive: true });
  await fs.mkdir(directory);
  await fs.writeFile(path.join(workspacePath, 'outputs', 'demo.html'), '<html></html>');
  await fs.writeFile(path.join(workspacePath, 'outputs', 'drawing.SVG'), '<svg></svg>');
  await fs.writeFile(path.join(workspacePath, 'outputs', 'notes.txt'), 'text');
  const run = { id: 'run-browser', provider: 'codex', mode: 'agent', objective: '生成文件', workspacePath,
    branch: 'feature/test', headSha: 'abc123', status: 'completed', result: '', error: '', events: [],
    changedFiles: [
      { path: 'outputs/demo.html', status: 'generated' },
      { path: 'outputs/drawing.SVG', status: 'generated' },
      { path: 'outputs/notes.txt', status: 'generated' },
      { path: 'outputs/removed.html', status: 'deleted' },
    ], createdAt: '2026-09-22T00:00:00.000Z', updatedAt: '2026-09-22T00:00:00.000Z' } as unknown as AgentRun;
  await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([run]));
  const opened: string[] = [];
  const service = await createAgentRuntimeService(directory, { adapters: [], openBrowserFile: async filePath => { opened.push(filePath); } });
  try {
    assert.deepEqual(await service.openChangedFileInBrowser(run.id, 'outputs/demo.html'), { opened: true, path: 'outputs/demo.html' });
    assert.deepEqual(await service.openChangedFileInBrowser(run.id, 'outputs/drawing.SVG'), { opened: true, path: 'outputs/drawing.SVG' });
    await assert.rejects(service.openChangedFileInBrowser(run.id, 'outputs/notes.txt'), /仅支持在浏览器中打开 HTML 或 SVG 文件/);
    await assert.rejects(service.openChangedFileInBrowser(run.id, 'outputs/removed.html'), /已删除/);
    await assert.rejects(service.openChangedFileInBrowser(run.id, 'outputs/unknown.html'), /不属于本轮改动/);
    assert.deepEqual(opened, [
      await fs.realpath(path.join(workspacePath, 'outputs', 'demo.html')),
      await fs.realpath(path.join(workspacePath, 'outputs', 'drawing.SVG')),
    ]);
  } finally { await service.close(); await fs.rm(root, { recursive: true, force: true }); }
});

test('会话内预览返回受限文件的 Git Diff 与内容，且终态运行持久化时自动剥离历史 teamContext', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-preview-file-test-'));
  const directory = path.join(root, 'data');
  const workspacePath = path.join(root, 'repo');
  await fs.mkdir(directory, { recursive: true });
  await exec('git', ['init', '-b', 'main', workspacePath]);
  await exec('git', ['-C', workspacePath, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', workspacePath, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(path.join(workspacePath, 'tracked.ts'), 'export const value = 1;\n');
  await fs.writeFile(path.join(workspacePath, 'gone.ts'), 'export const old = true;\n');
  await fs.writeFile(path.join(workspacePath, 'move.ts'), 'committed move baseline\n');
  await exec('git', ['-C', workspacePath, 'add', '.']);
  await exec('git', ['-C', workspacePath, 'commit', '-m', 'init']);
  await fs.writeFile(path.join(workspacePath, 'move.ts'), 'manual move baseline\n');

  const adapter: AgentRuntimeAdapter = {
    id: 'codex',
    health: async () => health('codex'),
    execute: async context => {
      await fs.writeFile(path.join(context.run.workspacePath, 'tracked.ts'), 'export const value = 2;\n');
      await fs.writeFile(path.join(context.run.workspacePath, 'created.ts'), 'export const fresh = "ok";\n');
      await fs.unlink(path.join(context.run.workspacePath, 'gone.ts'));
      await exec('git', ['-C', context.run.workspacePath, 'mv', 'move.ts', 'moved.ts']);
      await fs.writeFile(path.join(context.run.workspacePath, 'moved.ts'), 'this turn moved and edited\n');
      return '改动完成';
    },
  };
  const service = await createAgentRuntimeService(directory, { adapters: [adapter] });
  try {
    const started = await service.startTeamNode(
      { provider: 'codex', mode: 'agent', model: 'test-model', objective: '修改文件', workspacePath },
      {
        team: { taskId: 'task-preview', nodeId: 'node-preview', profileId: 'leader', profileName: 'Leader', round: 1, stage: 'execute' },
        context: 'X'.repeat(4096),
        parentConversationId: '',
        title: '修改文件',
      },
    );
    for (let attempt = 0; attempt < 80 && (!started.changedFiles || started.resultReady === false || started.status !== 'completed'); attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(started.status, 'completed');
    assert.equal(started.teamContext?.length, 4096, '内存态保留 teamContext');

    const modPreview = await service.previewChangedFile(started.id, 'tracked.ts');
    assert.equal(modPreview.status, 'modified');
    assert.match(modPreview.patch, /-export const value = 1;/);
    assert.match(modPreview.patch, /\+export const value = 2;/);
    assert.equal(modPreview.content, 'export const value = 2;\n');

    const addPreview = await service.previewChangedFile(started.id, 'created.ts');
    assert.equal(addPreview.status, 'added');
    assert.match(addPreview.patch, /^\+export const fresh = "ok";/m);

    const delPreview = await service.previewChangedFile(started.id, 'gone.ts');
    assert.equal(delPreview.status, 'deleted');
    assert.match(delPreview.patch, /-export const old = true;/);
    assert.equal(delPreview.content, '');

    const renamePreview = await service.previewChangedFile(started.id, 'moved.ts');
    assert.equal(renamePreview.status, 'renamed');
    assert.match(renamePreview.patch, /rename from move\.ts\nrename to moved\.ts/);
    assert.match(renamePreview.patch, /-manual move baseline\n\+this turn moved and edited/);
    assert.equal(started.changedFiles?.some(file => file.path === 'move.ts'), false);

    await assert.rejects(service.previewChangedFile(started.id, '../outside.ts'), /不属于本轮改动|超出/);
  } finally {
    await service.close();
  }

  const persisted = JSON.parse(await fs.readFile(path.join(directory, 'agent-runs.json'), 'utf8')) as AgentRun[];
  assert.equal(persisted[0]?.teamContext, undefined, '落盘账本剥离已完成轮次的冗余 teamContext');
  await fs.rm(root, { recursive: true, force: true });
});

test('本轮 Diff 使用运行前的脏文件，连续修改后和服务重新载入后仍可回看', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-frozen-file-test-'));
  const directory = path.join(root, 'data');
  const repository = path.join(root, 'repo');
  const workspacePath = path.join(repository, 'src');
  await fs.mkdir(workspacePath, { recursive: true });
  const outputs = path.join(root, 'codex-outputs');
  const report = path.join(outputs, 'report.xlsx');
  await fs.mkdir(outputs);
  await fs.writeFile(report, 'report');
  const file = path.join(workspacePath, 'tracked.ts');
  const reset = path.join(workspacePath, 'reset.ts');
  await exec('git', ['init', '-b', 'main', repository]);
  await exec('git', ['-C', repository, 'config', 'user.email', 'delivery@example.test']);
  await exec('git', ['-C', repository, 'config', 'user.name', 'Delivery Test']);
  await fs.writeFile(file, 'first line\ncommitted\n');
  await fs.writeFile(reset, 'clean again\n');
  await exec('git', ['-C', repository, 'add', '.']);
  await exec('git', ['-C', repository, 'commit', '-m', 'init']);
  await fs.writeFile(file, 'manual baseline\ncommitted\n');
  await fs.writeFile(reset, 'dirty before turn\n');
  const adapter: AgentRuntimeAdapter = { id: 'codex', health: async () => health('codex'),
    execute: async ({ run }) => {
      await fs.writeFile(file, `manual baseline\n${run.objective}\n`);
      if (run.objective === 'turn one') await fs.writeFile(reset, 'clean again\n');
      return `:codex-file-citation{path="${report}" artifact_kind="workbook" purpose="output"}`;
    } };
  async function openService() {
    const previous = process.env.DELIVERY_CODEX_OUTPUT_ROOTS;
    process.env.DELIVERY_CODEX_OUTPUT_ROOTS = outputs;
    try { return await createAgentRuntimeService(directory, { adapters: [adapter] }); }
    finally {
      if (previous === undefined) delete process.env.DELIVERY_CODEX_OUTPUT_ROOTS;
      else process.env.DELIVERY_CODEX_OUTPUT_ROOTS = previous;
    }
  }
  let service = await openService();
  async function complete(objective: string) {
    const run = await service.start({ provider: 'codex', mode: 'agent', model: 'test-model', objective, workspacePath });
    for (let count = 0; count < 100 && !run.resultReady; count++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(run.resultReady, true);
    assert.deepEqual(run.changedFiles?.find(file => file.path === report), { path: report, status: 'generated', source: 'codex-output' });
    return run.id;
  }
  try {
    const first = await complete('turn one');
    const second = await complete('turn two');
    const original = await service.previewChangedFile(first, 'src/tracked.ts');
    assert.equal(original.content, 'manual baseline\nturn one\n');
    assert.match(original.patch, /-committed\n\+turn one/);
    assert.doesNotMatch(original.patch, /-first line|\+manual baseline|turn two/);
    const replacement = await service.previewChangedFile(first, 'src/reset.ts');
    assert.equal(replacement.status, 'modified');
    assert.match(replacement.patch, /-dirty before turn\n\+clean again/);
    const recent = await service.previewChangedFile(second, 'src/tracked.ts');
    assert.match(recent.patch, /-turn one\n\+turn two/);

    await fs.unlink(file);
    await service.close();
    service = await openService();
    assert.deepEqual(await service.previewChangedFile(first, 'src/tracked.ts'), original);
    assert.deepEqual(await service.previewChangedFile(second, 'src/tracked.ts'), recent);
  } finally {
    await service.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Codex 产物引用只登记工作区或配置目录中的实际文件', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-citation-'));
  const workspace = path.join(dir, 'workspace');
  const outputs = path.join(dir, 'outputs');
  const report = path.join(outputs, '双端 统计.xlsx');
  const privateFile = path.join(dir, 'private.xlsx');
  const escape = path.join(outputs, 'escape.xlsx');
  const cite = (file: string, purpose = 'output') =>
    `:codex-file-citation{path="${file}" artifact_kind="workbook" purpose="${purpose}"}`;
  try {
    await fs.mkdir(workspace); await fs.mkdir(outputs);
    await fs.writeFile(report, 'workbook'); await fs.writeFile(privateFile, 'private');
    await fs.writeFile(path.join(workspace, 'local.xlsx'), 'local');
    await fs.symlink(privateFile, escape);
    assert.deepEqual(await resultArtifactFiles(workspace, cite('local.xlsx')), [{ path: 'local.xlsx', status: 'generated' }]);
    assert.deepEqual(await resultArtifactFiles(workspace, cite(report)), []);
    assert.deepEqual(await resultArtifactFiles(workspace, [cite(report), cite(escape), cite(privateFile),
      cite('local.xlsx', 'input'), '~~~text\n' + cite('local.xlsx') + '\n~~~'].join('\n'), { directories: [outputs] }),
    [{ path: report, status: 'generated', source: 'codex-output' }]);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('Codex 任务根目录自动登记不同日期的 outputs，并拒绝目录外文件和跨任务链接', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-task-output-'));
  const workspace = path.join(dir, 'workspace');
  const tasksRoot = path.join(dir, 'Codex');
  const firstTask = path.join(tasksRoot, '2026-11-23', 'first');
  const secondTask = path.join(tasksRoot, '2026-11-24', 'second');
  const firstOutput = path.join(firstTask, 'outputs');
  const secondOutput = path.join(secondTask, 'outputs');
  const firstReport = path.join(firstOutput, 'report.xlsx');
  const secondReport = path.join(secondOutput, 'nested', '复测报告.xlsx');
  const privateFile = path.join(secondTask, 'private.xlsx');
  const crossTaskLink = path.join(firstOutput, 'cross-task.xlsx');
  const linkedTask = path.join(tasksRoot, '2026-11-24', 'linked');
  const cite = (file: string) => `:codex-file-citation{path="${file}" purpose="output"}`;

  try {
    await fs.mkdir(workspace);
    await fs.mkdir(firstOutput, { recursive: true });
    await fs.mkdir(path.dirname(secondReport), { recursive: true });
    await Promise.all([firstReport, secondReport, privateFile].map(file => fs.writeFile(file, 'sample')));
    await fs.symlink(secondReport, crossTaskLink);
    await fs.symlink(secondTask, linkedTask);
    const result = [firstReport, secondReport, privateFile, crossTaskLink,
      path.join(linkedTask, 'outputs', 'nested', '复测报告.xlsx')].map(cite).join('\n');
    assert.deepEqual(await resultArtifactFiles(workspace, result, { tasksRoot }),
      [firstReport, secondReport].map(file => ({ path: file, status: 'generated', source: 'codex-output' })));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('Codex 会话产物可以回读历史引用，且只登记该会话的文件', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-conversation-output-'));
  const previousRoot = process.env.DELIVERY_CODEX_CONVERSATION_OUTPUT_ROOT;
  const conversationId = 'fd369085-2dc7-4b3b-9cc0-be9c127836de';
  const otherId = 'fd369085-2dc7-4b3b-9cc0-be9c127836df';
  const outputs = path.join(dir, 'outputs');
  const report = path.join(outputs, conversationId, '报表.xlsx');
  const other = path.join(outputs, otherId, '报表.xlsx');
  const link = path.join(path.dirname(report), '跨会话.xlsx');
  const workspacePath = path.join(dir, 'workspace');
  const directory = path.join(dir, 'state');
  const id = '7e11b76e-6457-4582-9a34-761859305e23';
  const createdAt = new Date().toISOString();
  let service: Awaited<ReturnType<typeof createAgentRuntimeService>> | undefined;
  try {
    for (const location of [path.dirname(report), path.dirname(other), workspacePath, directory]) await fs.mkdir(location, { recursive: true });
    await Promise.all([report, other].map(file => fs.writeFile(file, 'sample')));
    await fs.symlink(other, link);
    const result = [report, other, link].map(file => `:codex-file-citation{path="${file}" purpose="output"}`).join('\n');
    await fs.writeFile(path.join(directory, 'agent-runs.json'), JSON.stringify([{
      id, conversationId, workspacePath, provider: 'codex', mode: 'agent', status: 'completed', objective: 'test',
      result, changedFiles: [], events: [], createdAt, updatedAt: createdAt,
    }]));
    process.env.DELIVERY_CODEX_CONVERSATION_OUTPUT_ROOT = outputs;
    service = await createAgentRuntimeService(directory, { adapters: [] });
    assert.deepEqual(service.getRun(id)?.changedFiles, [{ path: report, status: 'generated', source: 'codex-output' }]);
    assert.equal((await service.downloadChangedFile(id, report)).name, '报表.xlsx');
    await assert.rejects(service.downloadChangedFile(id, other), /不属于本轮/);
  } finally {
    if (previousRoot === undefined) delete process.env.DELIVERY_CODEX_CONVERSATION_OUTPUT_ROOT;
    else process.env.DELIVERY_CODEX_CONVERSATION_OUTPUT_ROOT = previousRoot;
    await service?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
