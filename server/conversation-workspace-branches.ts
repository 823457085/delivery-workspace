import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ConversationWorkspace } from '../shared/conversation-workspaces.js';
import type { AgentConversationProjectBinding } from '../shared/agent-runtime.js';
import { withProjectGitLock } from './project-git.js';
import { resolveWorkspaceDirectory } from './workspace-project.js';

const exec = promisify(execFile);

async function git(directory: string, args: string[]) {
  return (await exec('git', ['-c', 'core.hooksPath=/dev/null', '-C', directory, ...args], {
    timeout: 30_000, maxBuffer: 2_000_000,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), GIT_TERMINAL_PROMPT: '0' },
  })).stdout;
}

async function commonDirectory(directory: string) {
  return fs.realpath((await git(directory, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).replace(/\r?\n$/, ''));
}

async function worktrees(directory: string) {
  const output = await git(directory, ['worktree', 'list', '--porcelain', '-z']);
  return output.split('\0\0').filter(Boolean).map(record => {
    const [location, ...fields] = record.split('\0');
    return { path: location.slice(9), ref: fields.find(field => field.startsWith('branch '))?.slice(7),
      head: fields.find(field => field.startsWith('HEAD '))?.slice(5),
      locked: fields.some(field => field === 'locked' || field.startsWith('locked ')) };
  });
}

async function pathExists(target: string) {
  return fs.lstat(target).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
}

type ProjectBinding = AgentConversationProjectBinding;
type GitBinding = Extract<ProjectBinding, { branch: string }>;

async function verifyCheckout(binding: GitBinding, expectedCommit?: string) {
  const directory = binding.workspacePath;
  try {
    const common = await commonDirectory(binding.sourcePath);
    const ref = `refs/heads/${binding.branch}`;
    const registration = (await worktrees(binding.sourcePath)).find(item => item.path === directory);
    if (await fs.realpath(directory) !== directory || await commonDirectory(directory) !== common
      || (await git(directory, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, '') !== directory
      || registration?.ref !== ref || (await git(directory, ['symbolic-ref', '--quiet', 'HEAD'])).trim() !== ref) {
      throw new Error('目录、Git 登记或检出分支不匹配');
    }
    const headSha = (await git(directory, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim();
    if (registration.head !== headSha || (expectedCommit && headSha !== expectedCommit)) throw new Error('实际 HEAD 与预期不一致');
  } catch (error) {
    throw Object.assign(new Error(`无法确认会话工作区 ${directory}（应检出 ${binding.branch}），请核对 Git worktree 登记及当前分支`, { cause: error }),
      { statusCode: 409 });
  }
}

export async function verifyConversationWorkspaceBranches(bindings: readonly ProjectBinding[]) {
  for (const binding of bindings) {
    if (binding.readOnly) {
      const directory = binding.workspacePath;
      if (await fs.realpath(directory) !== directory || (directory !== binding.sourcePath &&
        await commonDirectory(directory) !== await commonDirectory(binding.sourcePath))) {
        throw Object.assign(new Error(`只读会话的项目目录已变化：${directory}`), { statusCode: 409 });
      }
      await git(directory, ['cat-file', '-e', `${binding.baseCommit}^{commit}`]);
    } else if (binding.branch !== undefined) {
      await verifyCheckout(binding);
    }
  }
}

/** A removed directory can leave behind the original worktree's index, including staged changes. */
async function restoreRegisteredCheckout(binding: GitBinding) {
  const { workspacePath, sourcePath } = binding;
  const gitFile = path.join(workspacePath, '.git');
  const registrations = path.join(await commonDirectory(sourcePath), 'worktrees');
  const entries = await fs.readdir(registrations, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const admin = path.join(registrations, entry.name);
    const pointer = await fs.readFile(path.join(admin, 'gitdir'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    if (!pointer || path.resolve(admin, pointer.replace(/\r?\n$/, '')) !== gitFile) continue;
    if (await fs.realpath(admin) !== admin || !(await fs.lstat(path.join(admin, 'index'))).isFile()) {
      throw new Error('原 worktree 的 Git 登记或暂存区不可用');
    }
    const staged = await fs.mkdtemp(path.join(path.dirname(workspacePath), '.restore-'));
    try {
      const gitOptions = ['--git-dir', admin, '--work-tree', staged];
      if (await git(sourcePath, [...gitOptions, 'ls-files', '--unmerged'])) throw new Error('原 worktree 暂存区含有未解决的冲突');
      // Checkout filters and disk writes may fail. Publish a complete directory so the next attempt can retry.
      await git(sourcePath, [...gitOptions, 'checkout-index', '--all', '--prefix', staged + path.sep]);
      await fs.writeFile(path.join(staged, '.git'), `gitdir: ${admin}\n`, { flag: 'wx' });
      if (await pathExists(workspacePath)) throw new Error('原 worktree 路径已被占用');
      await fs.rename(staged, workspacePath);
    } catch (error) {
      await fs.rm(staged, { recursive: true, force: true });
      throw error;
    }
    return;
  }
  throw new Error('找不到对应的 worktree Git 登记');
}

export async function restoreMissingConversationWorkspaceBranches(bindings: readonly ProjectBinding[], root: string) {
  const managed = path.resolve(root);
  for (const binding of bindings) {
    if (!binding.branch || await pathExists(binding.workspacePath)) continue;
    const { workspacePath, sourcePath, branch } = binding;
    const key = path.basename(workspacePath);
    const owned = workspacePath === path.join(managed, key) && /^[0-9a-f]{64}$/.test(key) && branch === `feature/delivery-agent-${key}`;
    try {
      if (!owned) throw new Error('只有工作台托管的会话目录可以自动恢复');
      if (await fs.realpath(sourcePath) !== sourcePath) throw new Error('原项目路径已变化');
      await withProjectGitLock(sourcePath, async () => {
        if (await pathExists(workspacePath)) return verifyCheckout(binding);
        const ref = `refs/heads/${branch}`;
        const tip = (await git(sourcePath, ['show-ref', '--verify', '--hash', ref]).catch(() => '')).trim();
        if (!tip) throw new Error(`原会话分支 ${branch} 无法读取`);
        const records = await worktrees(sourcePath);
        const old = records.find(item => item.path === workspacePath);
        if (records.some(item => item.ref === ref && item.path !== workspacePath)) throw new Error('原会话分支已由其他工作区检出');
        if (old && (old.ref !== ref || old.head !== tip || old.locked)) throw new Error('原 worktree 登记已改变或已锁定');
        if (await fs.realpath(path.dirname(managed)) !== path.dirname(managed)) throw new Error('工作台托管根目录已变化');
        await fs.mkdir(managed, { recursive: true, mode: 0o700 });
        if (await fs.realpath(managed) !== managed) throw new Error('工作台托管根目录已变化');
        if (old) await restoreRegisteredCheckout(binding);
        else await git(sourcePath, ['worktree', 'add', '--no-guess-remote', '--', workspacePath, branch]);
        await verifyCheckout(binding, tip);
      });
    } catch (cause) {
      const unavailable = owned && !await pathExists(workspacePath).catch(() => true);
      throw Object.assign(new Error(`无法恢复会话工作区 ${workspacePath}：${cause instanceof Error ? cause.message : String(cause)}`, { cause }),
        { statusCode: 409, ...(unavailable ? { code: 'WORKTREE_UNAVAILABLE' } : {}) });
    }
  }
}

/** Resolve branches to immutable revisions without creating refs or modifying any checkout. */
export async function planConversationWorkspaceBranches(workspace: Pick<ConversationWorkspace, 'projectPaths' | 'projectBranches'>) {
  const bindings: ProjectBinding[] = [];
  for (const projectPath of workspace.projectPaths) {
    const sourcePath = await resolveWorkspaceDirectory(projectPath);
    const branches = workspace.projectBranches?.[projectPath] || [];
    if (!branches.length) {
      if (!bindings.some(binding => binding.sourcePath === sourcePath && !binding.baseBranch)) bindings.push({ sourcePath, workspacePath: sourcePath });
      continue;
    }
    const registered = await worktrees(sourcePath);
    const sourceRoot = await fs.realpath((await git(sourcePath, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, ''));
    for (const baseBranch of branches) {
      const baseRef = `refs/heads/${baseBranch}`;
      let baseCommit: string;
      try {
        await git(sourcePath, ['check-ref-format', baseRef]);
        baseCommit = (await git(sourcePath, ['rev-parse', '--verify', `${baseRef}^{commit}`])).trim();
      } catch {
        throw new Error(`项目 ${sourcePath} 的分支 ${baseBranch} 不存在，请在工作区中重新选择`);
      }
      if (!bindings.some(binding => binding.sourcePath === sourcePath && binding.baseBranch === baseBranch)) {
        const checkout = registered.find(item => item.ref === baseRef && item.head === baseCommit);
        const workspacePath = checkout && await fs.realpath(checkout.path).catch(() => '') === checkout.path
          ? checkout.path : sourceRoot;
        bindings.push({ sourcePath, workspacePath, baseBranch, baseCommit, readOnly: true });
      }
    }
  }
  return bindings;
}

export async function prepareConversationWorkspaceBranches(workspace: ConversationWorkspace, root: string, conversationId: string) {
  return materializeConversationWorkspaceBranches(await planConversationWorkspaceBranches(workspace), root, conversationId);
}

/** Promote only planned branches, using the revisions captured during the read-only turn. */
export async function materializeConversationWorkspaceBranches(planned: readonly ProjectBinding[], root: string, conversationId: string) {
  const worktreeRoot = path.resolve(root);
  const bindings: ProjectBinding[] = [];
  const toCreate: GitBinding[] = [];
  for (const binding of planned) {
    if (!binding.readOnly) {
      bindings.push(binding);
      continue;
    }
    const { sourcePath, baseBranch, baseCommit } = binding;
    const common = await commonDirectory(sourcePath);
    const key = createHash('sha256').update(`${conversationId}\0${common}\0${sourcePath}\0${baseBranch}`).digest('hex');
    const checkout = { sourcePath, baseBranch, baseCommit, workspacePath: path.join(worktreeRoot, key), branch: `feature/delivery-agent-${key}` };
    bindings.push(checkout);
    toCreate.push(checkout);
  }
  const created: GitBinding[] = [];
  const rollback = async (error: unknown) => {
    const retained: string[] = [];
    for (const binding of created.splice(0).reverse()) {
      const { sourcePath, workspacePath, branch, baseCommit } = binding;
      const ref = `refs/heads/${branch}`;
      try {
        await withProjectGitLock(sourcePath, async () => {
          const records = await worktrees(sourcePath);
          if (records.some(item => item.path === workspacePath)) {
            await verifyCheckout(binding, baseCommit);
            if ((await git(workspacePath, ['status', '--porcelain', '--untracked-files=all', '--ignored=matching'])).trim()) {
              throw new Error('目录有本地文件或改动');
            }
            await git(sourcePath, ['worktree', 'remove', '--', workspacePath]);
          }
          if (await pathExists(workspacePath) || (await worktrees(sourcePath)).some(item => item.ref === ref)) {
            throw new Error('目录或分支已被占用');
          }
          await git(sourcePath, ['update-ref', '-d', ref, baseCommit]);
        });
      } catch {
        retained.push(`${workspacePath}（${branch}）`);
      }
    }
    if (retained.length) {
      throw Object.assign(new Error(`${error instanceof Error ? error.message : String(error)}；以下会话目录或分支需要核对，已保留：${retained.join('、')}`, { cause: error }),
        { statusCode: 409 });
    }
    throw error;
  };
  try {
    if (toCreate.length) {
      await fs.mkdir(worktreeRoot, { recursive: true, mode: 0o700 });
      if (await fs.realpath(worktreeRoot) !== worktreeRoot) throw new Error('会话 worktree 根目录已改变，请检查本机目录');
    }
    for (const binding of toCreate) {
      const { sourcePath, workspacePath, branch, baseCommit } = binding;
      await withProjectGitLock(sourcePath, async () => {
        const ref = `refs/heads/${branch}`;
        const records = await worktrees(sourcePath);
        if (await pathExists(workspacePath) || records.some(item => item.path === workspacePath || item.ref === ref)) {
          throw Object.assign(new Error(`会话 worktree 目标已占用：${workspacePath}（${branch}），请检查目录和 Git 登记`), { statusCode: 409 });
        }
        // An all-zero old value ensures the ref is created by this attempt, even if another Git client races.
        try { await git(sourcePath, ['update-ref', ref, baseCommit, '0'.repeat(baseCommit.length)]); }
        catch (error) {
          throw new Error(`无法创建会话分支 ${branch}，请检查 Git 引用（项目 ${sourcePath}）`, { cause: error });
        }
        created.push(binding);
        try { await git(sourcePath, ['worktree', 'add', '--no-guess-remote', '--', workspacePath, branch]); }
        catch (error) {
          throw new Error(`会话 worktree 创建失败：${workspacePath}（${branch}），请检查 Git 和本机目录`, { cause: error });
        }
        await verifyCheckout(binding, baseCommit);
      });
    }
    return { bindings, rollback };
  } catch (error) {
    return rollback(error);
  }
}

export function conversationWorkspaceContext(bindings: readonly ProjectBinding[], primary: string) {
  if (!bindings.length) return '';
  const projects = bindings.map((item, i) => {
    const directory = `- ${i === 0 && item.workspacePath === primary ? '主执行目录' : '关联目录'}：${JSON.stringify(item.workspacePath)}`;
    if (item.readOnly) return `${directory}；只读基线：${JSON.stringify(item.baseBranch)}（${item.baseCommit}）。核对当前分支和 HEAD 后可浏览匹配的目录，否则使用 git show 或 git grep 读取指定提交。若工具无法读取该版本，请说明限制。`;
    return item.baseCommit !== undefined
      ? `${directory}；项目基线：${JSON.stringify(item.baseBranch)}（${item.baseCommit}）；工作分支：${JSON.stringify(item.branch)}`
      : directory;
  });
  return `\n\n[工作区项目与分支]\n${projects.join('\n')}\n请在对应目录操作，访问其他分支时请勿切换主目录分支。`;
}
