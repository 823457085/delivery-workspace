import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { requireSupportedNode } from './runtime-requirements.mjs';

requireSupportedNode();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const development = process.argv.includes('--dev');
if (!development && !fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('未找到前端构建，请先执行 pnpm run setup 或 pnpm build。开发模式使用 pnpm dev。');
  process.exit(1);
}
let child;
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    child?.kill(signal);
  });
}

function startBackend() {
  // 每次启动都重新加载 .env。IPC 让后端能确认自己仍有启动器托管。
  child = spawn(process.execPath, ['--env-file-if-exists=.env', '--import', './server/plugins/bootstrap.mjs',
    '--import', 'tsx', 'server/index.ts', ...(development ? ['--dev'] : [])], {
    cwd: root,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env, DELIVERY_WORKSPACE_LAUNCHER: '1',
      DELIVERY_CREDENTIALS_FILE: process.env.DELIVERY_CREDENTIALS_FILE || path.join(root, '.env') },
  });
  child.once('error', () => {
    console.error('启动失败，请执行 pnpm run setup 安装依赖。');
    process.exitCode = 1;
  });
  child.once('close', (code, signal) => {
    // 75 仅由完成安全重启检查的后端返回。普通退出或崩溃保持原行为。
    if (code === 75 && !stopping) {
      console.log('工作台后端已关闭，正在重新启动。');
      startBackend();
    } else {
      process.exit(code ?? (signal || process.exitCode ? 1 : 0));
    }
  });
}

startBackend();
