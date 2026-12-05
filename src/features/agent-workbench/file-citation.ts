import type { AgentRun } from '../../../shared/agent-runtime';

export function citedRunFile(path: string, run?: Pick<AgentRun, 'id' | 'workspacePath' | 'changedFiles'>) {
  if (!run || !/^[0-9a-f-]{36}$/.test(run.id)) return;
  const absolute = (value: string) => {
    const normalized = value.replaceAll('\\', '/');
    return /^(?:\/|[a-z]:\/)/i.test(normalized)
      ? normalized
      : run.workspacePath.replaceAll('\\', '/').replace(/\/$/, '') + '/' + normalized.replace(/^\.\//, '');
  };
  const citedPath = absolute(path);
  const file = run.changedFiles?.find(file => file.status !== 'deleted' && absolute(file.path) === citedPath);
  if (!file) return;
  return { runId: run.id, path: file.path };
}

export type RunFileAction = 'open-file' | 'open-default-file' | 'reveal-file' | 'open-browser';

export async function requestRunFileAction(file: { runId: string; path: string }, action: RunFileAction) {
  const response = await fetch(`/api/agent-runtimes/runs/${encodeURIComponent(file.runId)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Delivery-Confirmed': 'yes' },
    body: JSON.stringify({ path: file.path }),
  });
  const result = await response.json() as { message?: string };
  if (response.status === 404 && result.message === 'Agent 执行接口不存在'
    && (action === 'open-default-file' || action === 'open-browser')) {
    throw new Error('文件打开接口尚未生效，请重启 Delivery Workspace');
  }
  if (!response.ok) throw new Error(result.message || '打开文件失败');
}
