import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { listCodexSkills, skillDisplayDescription } from '../server/codex-skills.js';

test('Apex Skill 候选使用中文说明', () => {
  assert.equal(
    skillDisplayDescription('apex-jira-feature-development', 'English description'),
    '从 Jira 需求开始实现或继续 Apex 前端开发，包含工作区、分支和验证流程。',
  );
  assert.equal(skillDisplayDescription('delivery-test-skill', 'English description'), 'English description');
});

test('Apex Skill 中文化后仍可按原英文说明搜索', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'delivery-localized-skill-test-'));
  const skillDirectory = path.join(workspace, '.agents', 'skills', 'hardcode-i18n-scanner');
  await fs.mkdir(skillDirectory, { recursive: true });
  await fs.writeFile(path.join(skillDirectory, 'SKILL.md'), `---
name: hardcode-i18n-scanner
description: Scan Apex hardcoded text and export locale keys.
---
`);
  try {
    const skills = await listCodexSkills(workspace, 'apex');
    const skill = skills.find((item) => item.invocation === 'hardcode-i18n-scanner');
    assert.equal(skill?.description, '扫描并改造前端硬编码中文与国际化问题，支持位置码规范化、校验和 Excel 导出。');
    assert.equal('searchDescription' in (skill || {}), false);
  } finally { await fs.rm(workspace, { recursive: true, force: true }); }
});

test('Codex Skill 候选读取当前项目元数据并保留完整描述', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'delivery-skill-test-'));
  const skillDirectory = path.join(workspace, '.agents', 'skills', 'delivery-test-skill');
  await fs.mkdir(skillDirectory, { recursive: true });
  await fs.writeFile(path.join(skillDirectory, 'SKILL.md'), `---
name: delivery-test-skill
description: >
  Verify that project skills are discoverable
  from the unified mention picker.
---
`);
  try {
    const skills = await listCodexSkills(workspace, 'delivery-test-skill');
    assert.deepEqual(skills, [{
      name: 'delivery-test-skill',
      invocation: 'delivery-test-skill',
      description: 'Verify that project skills are discoverable from the unified mention picker.',
      source: 'project',
      sourceLabel: '当前项目',
    }]);
  } finally { await fs.rm(workspace, { recursive: true, force: true }); }
});

test('工作区 Skills 先返回，后台市场发现合并请求并补齐已启用插件', { skip: process.platform === 'win32' }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'delivery-skill-discovery-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const workspace = path.join(root, 'project');
  const home = path.join(root, 'codex-home');
  const projectSkill = path.join(workspace, '.agents', 'skills', 'quick-local');
  const pluginSkill = path.join(home, 'plugins', 'cache', 'test-market', 'test-plugin', '1.0.0', 'skills', 'remote-helper');
  await fs.mkdir(projectSkill, { recursive: true });
  await fs.mkdir(pluginSkill, { recursive: true });
  await fs.writeFile(path.join(projectSkill, 'SKILL.md'), '---\nname: quick-local\n---\n');
  await fs.writeFile(path.join(pluginSkill, 'SKILL.md'), '---\nname: remote-helper\n---\n');
  const binary = path.join(root, 'codex');
  const lookupLog = path.join(root, 'lookup-log');
  await fs.writeFile(path.join(root, 'codex-code-mode-host'), '#!/bin/sh\n', { mode: 0o700 });
  await fs.writeFile(binary, `#!${process.execPath}
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(lookupLog)}, process.argv.slice(2).join(' ') + '\\n');
setTimeout(() => console.log(JSON.stringify({ installed: [
  { name: 'test-plugin', version: '1.0.0', marketplaceName: 'test-market', enabled: true },
] })), 500);
`, { mode: 0o700 });
  const script = `
    import assert from 'node:assert/strict';
    import fs from 'node:fs/promises';
    import { listCodexSkillCatalog } from './server/codex-skills.ts';
    const query = () => listCodexSkillCatalog(${JSON.stringify(workspace)});
    const [a, b] = await Promise.all([query(), query()]);
    for (const first of [a, b]) {
      assert.equal(first.pluginDiscoveryPending, true);
      assert.deepEqual(first.skills.map(skill => skill.invocation), ['quick-local']);
    }
    let catalog;
    do { await new Promise(resolve => setTimeout(resolve, 25)); catalog = await query(); }
    while (catalog.pluginDiscoveryPending);
    assert.deepEqual(catalog.skills.map(skill => skill.invocation), ['quick-local', 'test-plugin:remote-helper']);
    assert.deepEqual((await fs.readFile(${JSON.stringify(lookupLog)}, 'utf8')).trim().split('\\n'), ['plugin list --json --marketplace test-market']);
  `;
  await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    env: { ...process.env, CODEX_HOME: home, DELIVERY_CODEX_BIN: binary }, timeout: 5000,
  });
});
