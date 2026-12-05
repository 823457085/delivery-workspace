import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { agentFilePreviewKind, type AgentFilePreview } from '../shared/agent-file-preview.js';

const exec = promisify(execFile);
const maxTextBytes = 512 * 1024;

export async function previewAgentArtifact(root: string, file: { path: string; name: string }, sheetIndex: number): Promise<AgentFilePreview> {
  const kind = agentFilePreviewKind(file.name);
  if (kind === 'markdown') {
    const handle = await fs.open(file.path, 'r');
    try {
      const buffer = Buffer.alloc(maxTextBytes + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return { kind, content: buffer.subarray(0, Math.min(bytesRead, maxTextBytes)).toString('utf8'), truncated: bytesRead > maxTextBytes };
    } finally { await handle.close(); }
  }
  if (kind === 'workbook') {
    try {
      const { stdout } = await exec('/usr/bin/python3', [path.join(root, 'scripts/refactor-workbook.py'), 'preview', file.path, String(sheetIndex)],
        { timeout: 8000, maxBuffer: 1_000_000 });
      return { ...JSON.parse(stdout), kind };
    } catch {
      throw new Error('Excel 预览失败，请检查文件格式，或下载后用表格应用打开');
    }
  }
  throw new Error('该文件类型暂不支持在线预览');
}

export async function openHostFile(defaultPath: string, reveal = false) {
  try {
    await exec('/usr/bin/open', reveal ? ['-R', defaultPath] : [defaultPath], { timeout: 5000, maxBuffer: 64_000 });
  } catch { throw new Error(reveal ? '无法在文件夹中显示该文件' : '无法使用主机的默认应用打开文件'); }
}
