import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { conversationWorkspaceContext, materializeConversationWorkspaceBranches, planConversationWorkspaceBranches,
  prepareConversationWorkspaceBranches, restoreMissingConversationWorkspaceBranches, verifyConversationWorkspaceBranches } from '../server/conversation-workspace-branches.js';
import { createConversationWorkspaces } from '../server/conversation-workspaces.js';

const exec = promisify(execFile);
const git = async (directory: string, ...args: string[]) => (await exec('git', [
  '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', '-C', directory, ...args,
])).stdout.trim();

async function fixture(t: import('node:test').TestContext) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'multi-branch-workspace-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'project');
  await fs.mkdir(source);
  await git(source, 'init', '-b', 'main');
  await git(source, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-m', 'init');
  for (const branch of ['feature/a', 'feature/b']) await git(source, 'branch', branch);
  return { root, source, managed: path.join(root, 'managed'),
    workspace: { id: 'group', name: 'test', projectPaths: [source], projectBranches: { [source]: ['feature/a', 'feature/b'] } } };
}

test('相对工作区根目录以工作台进程目录为准，分支排序与原目录不受影响', async t => {
  const f = await fixture(t);
  const previousDirectory = process.cwd();
  const relativeRoot = path.join('.data', 'conversation-branch-workspaces');
  try {
    process.chdir(f.root);
    const workspace = { ...f.workspace, projectBranches: { [f.source]: ['feature/b', 'main', 'feature/a'] } };
    const { bindings } = await prepareConversationWorkspaceBranches(workspace, relativeRoot, randomUUID());
    assert.deepEqual(bindings.map(binding => binding.baseBranch), ['feature/b', 'main', 'feature/a']);
    const expectedRoot = await fs.realpath(path.join(f.root, relativeRoot));
    assert.deepEqual(bindings.map(binding => path.dirname(binding.workspacePath)), Array(3).fill(expectedRoot));
    assert.deepEqual(await Promise.all(bindings.map(binding => git(binding.workspacePath, 'branch', '--show-current'))),
      bindings.map(binding => binding.branch));
    assert.equal(await git(f.source, 'branch', '--show-current'), 'main');
    await assert.rejects(fs.stat(path.join(f.source, relativeRoot)), { code: 'ENOENT' });
  } finally {
    process.chdir(previousDirectory);
  }
});

test('缺失基线在创建前拒绝，后续路径占用只回滚本次成功创建的干净目录和分支', async t => {
  const f = await fixture(t);
  const conversationId = randomUUID();
  await assert.rejects(prepareConversationWorkspaceBranches(
    { ...f.workspace, projectBranches: { [f.source]: ['feature/a', 'missing'] } }, f.managed, conversationId), /不存在/);
  await assert.rejects(fs.stat(f.managed), { code: 'ENOENT' });
  const common = await fs.realpath(await git(f.source, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
  const key = createHash('sha256').update(`${conversationId}\0${common}\0${f.source}\0feature/b`).digest('hex');
  const collision = path.join(f.managed, key);
  await fs.mkdir(collision, { recursive: true });
  await fs.writeFile(path.join(collision, 'keep'), 'keep');
  const before = await git(f.source, 'worktree', 'list', '--porcelain');
  await assert.rejects(prepareConversationWorkspaceBranches(f.workspace, f.managed, conversationId),
    error => error instanceof Error && error.message.includes(collision) && error.message.includes('目标已占用'));
  assert.deepEqual(await fs.readdir(f.managed), [key]);
  assert.equal(await fs.readFile(path.join(collision, 'keep'), 'utf8'), 'keep');
  assert.equal(await git(f.source, 'worktree', 'list', '--porcelain'), before);
  assert.equal(await git(f.source, 'branch', '--list', 'feature/delivery-agent-*'), '');
});

test('回滚保留已变化的会话目录及提交，原样返回具体目录', async t => {
  const f = await fixture(t);
  const { bindings, rollback } = await prepareConversationWorkspaceBranches(f.workspace, f.managed, randomUUID());
  const [edited, clean] = bindings;
  await git(edited.workspacePath, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-m', 'new');
  const commit = await git(edited.workspacePath, 'rev-parse', 'HEAD');
  await fs.writeFile(path.join(edited.workspacePath, 'keep'), 'keep');
  await verifyConversationWorkspaceBranches(bindings);
  await assert.rejects(rollback(new Error('fixture')), error => error instanceof Error && error.message.includes(edited.workspacePath));
  assert.equal(await git(edited.workspacePath, 'rev-parse', 'HEAD'), commit);
  assert.equal(await fs.readFile(path.join(edited.workspacePath, 'keep'), 'utf8'), 'keep');
  assert.equal(await git(f.source, 'branch', '--list', clean.branch!), '');
  await assert.rejects(fs.stat(clean.workspacePath), { code: 'ENOENT' });
});

test('未配置分支沿用原目录并保留本地文件', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.source, 'keep'), 'keep');
  const { bindings } = await prepareConversationWorkspaceBranches({ ...f.workspace, projectBranches: {} }, f.managed, randomUUID());
  assert.deepEqual(bindings, [{ sourcePath: f.source, workspacePath: f.source }]);
  assert.equal(await fs.readFile(path.join(bindings[0].workspacePath, 'keep'), 'utf8'), 'keep');
  await assert.rejects(fs.stat(f.managed), { code: 'ENOENT' });
});

test('正常移除会话目录后，从原工作分支的最新提交恢复，不回退到创建基线', async t => {
  const f = await fixture(t);
  const { bindings: [binding] } = await prepareConversationWorkspaceBranches(f.workspace, f.managed, randomUUID());
  await fs.writeFile(path.join(binding.workspacePath, 'result'), 'session commit');
  await git(binding.workspacePath, 'add', 'result');
  await git(binding.workspacePath, '-c', 'user.name=Test', '-c', 'user.email=x@y', 'commit', '-m', 'session update');
  const tip = await git(binding.workspacePath, 'rev-parse', 'HEAD');
  await git(f.source, 'worktree', 'remove', '--', binding.workspacePath);
  await restoreMissingConversationWorkspaceBranches([binding], f.managed);
  await verifyConversationWorkspaceBranches([binding]);
  assert.notEqual(tip, binding.baseCommit);
  assert.equal(await git(binding.workspacePath, 'rev-parse', 'HEAD'), tip);
  assert.equal(await fs.readFile(path.join(binding.workspacePath, 'result'), 'utf8'), 'session commit');
  assert.equal(await git(f.source, 'status', '--porcelain'), '');
});

test('直接删除目录后复用登记和暂存区，同时保留其他失效登记', async t => {
  const f = await fixture(t);
  const { bindings: [binding, other] } = await prepareConversationWorkspaceBranches(f.workspace, f.managed, randomUUID());
  const admin = await git(binding.workspacePath, 'rev-parse', '--absolute-git-dir');
  await fs.writeFile(path.join(binding.workspacePath, 'staged'), 'tracked in index');
  await git(binding.workspacePath, 'add', 'staged');
  await fs.rm(binding.workspacePath, { recursive: true });
  await fs.rm(other.workspacePath, { recursive: true });
  await restoreMissingConversationWorkspaceBranches([binding], f.managed);
  await verifyConversationWorkspaceBranches([binding]);
  assert.equal(await git(binding.workspacePath, 'rev-parse', '--absolute-git-dir'), admin);
  assert.equal(await git(binding.workspacePath, 'diff', '--cached', '--name-only'), 'staged');
  assert.equal(await fs.readFile(path.join(binding.workspacePath, 'staged'), 'utf8'), 'tracked in index');
  assert.ok((await git(f.source, 'worktree', 'list', '--porcelain')).includes(`worktree ${other.workspacePath}\n`));
  await assert.rejects(fs.stat(other.workspacePath), { code: 'ENOENT' });
});

test('恢复时保护删除的分支、异地检出、锁定登记、外部路径和已占用目录', async t => {
  const f = await fixture(t);
  const { bindings: [binding, other] } = await prepareConversationWorkspaceBranches(f.workspace, f.managed, randomUUID());
  const moved = path.join(f.root, 'moved');
  await git(f.source, 'worktree', 'move', '--', binding.workspacePath, moved);
  await assert.rejects(restoreMissingConversationWorkspaceBranches([binding], f.managed), { code: 'WORKTREE_UNAVAILABLE' });
  assert.equal(await git(moved, 'branch', '--show-current'), binding.branch);
  await git(f.source, 'worktree', 'remove', '--', moved);
  await git(f.source, 'branch', '-D', '--', binding.branch!);
  await assert.rejects(restoreMissingConversationWorkspaceBranches([binding], f.managed), { code: 'WORKTREE_UNAVAILABLE' });
  assert.equal(await git(f.source, 'branch', '--list', binding.branch!), '');
  await assert.rejects(restoreMissingConversationWorkspaceBranches([{ ...binding, workspacePath: moved }], f.managed), /只有工作台托管/);
  await assert.rejects(fs.stat(moved), { code: 'ENOENT' });
  await git(f.source, 'worktree', 'lock', '--reason', 'held', other.workspacePath);
  await fs.rm(other.workspacePath, { recursive: true });
  await assert.rejects(restoreMissingConversationWorkspaceBranches([other], f.managed), { code: 'WORKTREE_UNAVAILABLE' });
  await fs.mkdir(other.workspacePath);
  await fs.writeFile(path.join(other.workspacePath, 'keep'), 'external data');
  await restoreMissingConversationWorkspaceBranches([other], f.managed);
  await assert.rejects(verifyConversationWorkspaceBranches([other]), { statusCode: 409 });
  assert.equal(await fs.readFile(path.join(other.workspacePath, 'keep'), 'utf8'), 'external data');
});

test('检出过滤器失败不会留下部分目录，修复过滤器后可重试', async t => {
  const f = await fixture(t);
  const { bindings: [binding] } = await prepareConversationWorkspaceBranches(f.workspace, f.managed, randomUUID());
  await git(f.source, 'config', 'filter.recover.clean', 'cat');
  await git(f.source, 'config', 'filter.recover.smudge', 'false');
  await git(f.source, 'config', 'filter.recover.required', 'true');
  await fs.writeFile(path.join(binding.workspacePath, '.gitattributes'), 'filtered filter=recover\n');
  await fs.writeFile(path.join(binding.workspacePath, 'filtered'), 'session content');
  await git(binding.workspacePath, 'add', '.gitattributes', 'filtered');
  await fs.rm(binding.workspacePath, { recursive: true });
  const before = await fs.readdir(f.managed);
  await assert.rejects(restoreMissingConversationWorkspaceBranches([binding], f.managed), { code: 'WORKTREE_UNAVAILABLE' });
  assert.deepEqual(await fs.readdir(f.managed), before);
  await git(f.source, 'config', 'filter.recover.smudge', 'cat');
  await restoreMissingConversationWorkspaceBranches([binding], f.managed);
  assert.equal(await fs.readFile(path.join(binding.workspacePath, 'filtered'), 'utf8'), 'session content');
});

test('只读会话复用已有检出目录，其他分支即使共用目录也保持各自基线，首次开发使用原提交', async t => {
  const f = await fixture(t);
  const checkout = path.join(f.root, 'existing');
  await git(f.source, 'worktree', 'add', '--', checkout, 'feature/b');
  const initialTrees = await git(f.source, 'worktree', 'list', '--porcelain');
  const workspace = { ...f.workspace, projectBranches: { [f.source]: ['feature/a', 'main', 'feature/b'] } };
  const planned = await planConversationWorkspaceBranches(workspace);
  assert.deepEqual(planned.map(binding => binding.workspacePath), [f.source, f.source, checkout]);
  assert.ok(planned.every(binding => binding.readOnly && !binding.branch));
  assert.match(conversationWorkspaceContext(planned, f.source), /只读基线："feature\/a"/);
  assert.equal(await git(f.source, 'worktree', 'list', '--porcelain'), initialTrees);
  assert.equal(await git(f.source, 'branch', '--list', 'feature/delivery-agent-*'), '');
  await assert.rejects(fs.stat(f.managed), { code: 'ENOENT' });

  await git(f.source, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-m', 'advance');
  const currentHead = await git(f.source, 'rev-parse', 'HEAD');
  assert.notEqual(currentHead, planned[1].baseCommit);
  await verifyConversationWorkspaceBranches(planned);
  const id = randomUUID();
  const { bindings } = await materializeConversationWorkspaceBranches(planned, f.managed, id);
  assert.ok(bindings.every(binding => !binding.readOnly && binding.branch));
  for (const [index, binding] of bindings.entries()) {
    assert.equal(await git(binding.workspacePath, 'rev-parse', 'HEAD'), planned[index].baseCommit);
  }
  assert.equal(await git(f.source, 'rev-parse', 'HEAD'), currentHead);
  assert.equal(await git(checkout, 'branch', '--show-current'), 'feature/b');
  assert.deepEqual((await materializeConversationWorkspaceBranches(bindings, f.managed, id)).bindings, bindings);
});

test('分支多选及顺序保存重载，旧数据兼容，拒绝其他项目的分支配置', async t => {
  const f = await fixture(t);
  const file = path.join(f.root, 'groups.json');
  const store = await createConversationWorkspaces(file);
  let state = await store.update({ action: 'save', revision: 0, workspace: { name: 'old', projectPaths: [f.source] } });
  assert.equal((await createConversationWorkspaces(file)).read().workspaces[0].projectBranches, undefined);
  const withTrailingSeparator = f.source + path.sep;
  state = await store.update({ action: 'save', revision: state.revision, workspace: { ...state.workspaces[0], projectPaths: [withTrailingSeparator],
    projectBranches: { [withTrailingSeparator]: ['feature/b', 'feature/a', 'feature/b'] } } });
  assert.deepEqual((await createConversationWorkspaces(file)).read().workspaces[0].projectBranches?.[f.source], ['feature/b', 'feature/a']);
  await assert.rejects(store.update({ action: 'save', revision: state.revision, workspace: { ...state.workspaces[0],
    projectBranches: { '/other': ['main'] } } }), /属于/);
  assert.deepEqual(store.read(), state);
});
