import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { AgentRunMode, AgentWorkspaceSelection } from '../shared/agent-runtime.js';
import { planConversationWorkspaceBranches, restoreMissingConversationWorkspaceBranches, verifyConversationWorkspaceBranches } from './conversation-workspace-branches.js';
import { gitWorktreeRoot } from './workspace-project.js';

export async function missingWorkspacePaths(paths: string[]) {
  const missing = await Promise.all(paths.map(async directory => {
    try { await fs.lstat(directory); return undefined; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return directory;
      throw error;
    }
  }));
  return missing.filter((directory): directory is string => directory !== undefined);
}

/** Only missing directories are recoverable here. Existing checkouts still go through the normal identity checks. */
export async function resolveConversationTurnWorkspace(original: AgentWorkspaceSelection, mode: AgentRunMode, runtime: string,
  conversationId: string, canRestore: (paths: string[]) => Promise<boolean>) {
  const paths = [original.workspacePath, ...original.additionalWorkspacePaths];
  let missing = await missingWorkspacePaths(paths);
  if (mode === 'agent' && missing.length && await canRestore(missing)) {
    try {
      await restoreMissingConversationWorkspaceBranches(original.projectBindings, path.join(runtime, 'workspaces'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'WORKTREE_UNAVAILABLE') throw error;
    }
    missing = await missingWorkspacePaths(paths);
  }
  // Never read files from an unrelated checkout that subsequently appeared at the old path.
  if (mode !== 'agent' || missing.length) {
    for (const binding of original.projectBindings) {
      if (missing.includes(binding.workspacePath)) continue;
      try { await verifyConversationWorkspaceBranches([binding]); }
      catch { missing.push(binding.workspacePath); }
    }
  }
  if (!missing.length) return { selection: original, mode, unavailable: false };

  const readable: AgentWorkspaceSelection['projectBindings'] = [];
  const available: string[] = [];
  for (const directory of paths) {
    const bindings = original.projectBindings.filter(item => item.workspacePath === directory);
    if (!missing.includes(directory)) {
      available.push(directory);
      readable.push(...bindings);
      continue;
    }
    for (const binding of bindings) {
      try {
        let replacement;
        if (binding.readOnly) {
          replacement = { ...binding, workspacePath: await gitWorktreeRoot(binding.sourcePath) };
          await verifyConversationWorkspaceBranches([replacement]);
        } else if (binding.branch) {
          // Resolve the conversation ref, which may contain commits beyond the original base.
          [replacement] = await planConversationWorkspaceBranches({ projectPaths: [binding.sourcePath],
            projectBranches: { [binding.sourcePath]: [binding.branch] } });
          replacement.workspacePath = await gitWorktreeRoot(binding.sourcePath);
          await verifyConversationWorkspaceBranches([replacement]);
        }
        if (replacement) {
          readable.push(replacement);
          available.push(replacement.workspacePath);
        }
      } catch { /* The source repository or ref may also be gone. Keep chat history available. */ }
    }
  }
  if (!available.length) {
    const id = createHash('sha256').update(conversationId).digest('hex');
    const fallback = path.resolve(runtime, 'sessions', id);
    await fs.mkdir(fallback, { recursive: true, mode: 0o700 });
    if (await fs.realpath(fallback) !== fallback) throw new Error('临时会话目录已变化，请检查本地数据目录');
    available.push(fallback);
  }
  const [workspacePath, ...additionalWorkspacePaths] = new Set(available);
  return { selection: { workspacePath, additionalWorkspacePaths, projectBindings: readable },
    mode: mode === 'agent' ? 'ask' as const : mode, unavailable: true };
}
