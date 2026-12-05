/**
 * 设计说明：Codex Skill 候选必须与当前工作区和本机已启用插件保持一致。
 * 本模块只读取 Skill 元数据；不读取正文、不修改 Codex 配置，也不安装或启用插件。
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AgentSkillOption } from '../shared/agent-runtime.js';
import { cliBinary, codexHome } from './cli-runtime.js';

const exec = promisify(execFile);
const pluginRootsByMarket = new Map<string, SkillRoot[]>();
let pluginRootsRequest: Promise<void> | undefined;
let checkPluginRootsAfter = 0;

const skillDescriptionsZh: Record<string, string> = {
  'bff-api-openapi-generation': '根据前端、旧接口、RPC Proto 和 Apex 规范设计或更新 BFF API 与 OpenAPI 契约。',
  'apex-frontend-tech-design-delivery': '基于 Jira、PRD、原型和仓库证据生成 Apex 前端技术方案，并按需交付到 Confluence 或 Jira。',
  'apex-jira-feature-development': '从 Jira 需求开始实现或继续 Apex 前端开发，包含工作区、分支和验证流程。',
  'hardcode-i18n-scanner': '扫描并改造前端硬编码中文与国际化问题，支持位置码规范化、校验和 Excel 导出。',
  'codebase-improve': '顾问式代码库全景体检与复核排优，生成带基线漂移检查与 STOP 熔断的自包含改造计划。',
};

export function skillDisplayDescription(name: string, fallback: string) {
  return skillDescriptionsZh[name] || fallback;
}

interface InstalledPlugin {
  name?: unknown;
  marketplaceName?: unknown;
  version?: unknown;
  enabled?: unknown;
  source?: { source?: unknown; path?: unknown };
}

interface SkillRoot {
  path: string;
  source: AgentSkillOption['source'];
  sourceLabel: string;
  namespace?: string;
}

interface SkillCandidate extends AgentSkillOption {
  searchDescription: string;
}

async function exists(target: string) {
  try { return (await fs.stat(target)).isDirectory(); } catch { return false; }
}

async function skillFiles(root: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  let entries;
  try { entries = await fs.readdir(root, { withFileTypes: true }); } catch { return []; }
  const direct = entries.find((entry) => entry.isFile() && entry.name === 'SKILL.md');
  if (direct) return [path.join(root, direct.name)];
  const nested = await Promise.all(entries.filter((entry) => entry.isDirectory())
    .map((entry) => skillFiles(path.join(root, entry.name), depth + 1)));
  return nested.flat();
}

function frontmatter(text: string, key: string) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  if (!block) return '';
  const lines = block.split(/\r?\n/);
  const index = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (index < 0) return '';
  const initial = lines[index].slice(key.length + 1).trim();
  if (!['>', '>-', '|', '|-'].includes(initial)) return initial.replace(/^['"]|['"]$/g, '').trim();
  const collected: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (/^[A-Za-z0-9_-]+:/.test(line)) break;
    if (line.trim()) collected.push(line.trim());
  }
  return collected.join(' ').trim();
}

async function readSkill(file: string, root: SkillRoot): Promise<SkillCandidate | undefined> {
  try {
    const text = await fs.readFile(file, 'utf8');
    const fallback = path.basename(path.dirname(file));
    const name = frontmatter(text, 'name') || fallback;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name)) return undefined;
    const originalDescription = frontmatter(text, 'description').replace(/\s+/g, ' ').slice(0, 240);
    return {
      name,
      invocation: root.namespace ? `${root.namespace}:${name}` : name,
      description: skillDisplayDescription(name, originalDescription),
      searchDescription: originalDescription,
      source: root.source,
      sourceLabel: root.sourceLabel,
    };
  } catch { return undefined; }
}

async function readPluginRoots(market?: string): Promise<SkillRoot[]> {
  const args = ['plugin', 'list', '--json', ...(market ? ['--marketplace', market] : [])];
  const output = await exec(cliBinary, args, { timeout: 10_000, maxBuffer: 2_000_000 });
  const parsed = JSON.parse(output.stdout) as { installed?: InstalledPlugin[] };
  const roots = await Promise.all((parsed.installed || []).filter(plugin => plugin.enabled === true)
    .map(async (plugin): Promise<SkillRoot | undefined> => {
      const name = typeof plugin.name === 'string' ? plugin.name : '';
      const marketplace = typeof plugin.marketplaceName === 'string' ? plugin.marketplaceName : '';
      const version = typeof plugin.version === 'string' ? plugin.version : '';
      if (!name) return undefined;
      const local = plugin.source?.source === 'local' && typeof plugin.source.path === 'string' ? plugin.source.path : '';
      const cached = marketplace && version ? path.join(codexHome, 'plugins', 'cache', marketplace, name, version) : '';
      const pluginRoot = local && await exists(local) ? local : cached && await exists(cached) ? cached : '';
      if (!pluginRoot || !await exists(path.join(pluginRoot, 'skills'))) return undefined;
      return { path: path.join(pluginRoot, 'skills'), source: 'plugin', sourceLabel: `插件 ${name}`, namespace: name };
    }));
  return roots.filter((root): root is SkillRoot => !!root);
}

async function refreshPluginRoots() {
  const entries = await fs.readdir(path.join(codexHome, 'plugins', 'cache'), { withFileTypes: true }).catch(() => []);
  const markets = entries.filter(entry => entry.isDirectory() && /^[a-z0-9][a-z0-9._-]*$/i.test(entry.name)).map(entry => entry.name);
  if (!markets.length) {
    const roots = await readPluginRoots();
    pluginRootsByMarket.clear();
    pluginRootsByMarket.set('', roots);
    return;
  }

  // Check installed marketplaces independently so a slow remote market cannot hide other installed plugins.
  for (const key of pluginRootsByMarket.keys()) if (key && !markets.includes(key)) pluginRootsByMarket.delete(key);
  const checked = await Promise.allSettled(markets.map(async market => {
    pluginRootsByMarket.set(market, await readPluginRoots(market));
  }));
  if (checked.every(result => result.status === 'rejected')) {
    const roots = await readPluginRoots();
    pluginRootsByMarket.clear();
    pluginRootsByMarket.set('', roots);
  } else pluginRootsByMarket.delete('');
}

function installedPluginRoots() {
  if (!pluginRootsRequest && Date.now() >= checkPluginRootsAfter) {
    pluginRootsRequest = refreshPluginRoots().catch(() => {}).finally(() => {
      checkPluginRootsAfter = Date.now() + 30_000;
      pluginRootsRequest = undefined;
    });
  }
  return { roots: [...pluginRootsByMarket.keys()].sort().flatMap(market => pluginRootsByMarket.get(market) || []),
    pending: !!pluginRootsRequest };
}

const rootCache = new Map<string, { expiresAt: number; skills: Promise<SkillCandidate[]> }>();
const personalSkillsRoot = path.join(codexHome, 'skills');

function readSkillRoot(root: SkillRoot) {
  const key = JSON.stringify([root.source, root.namespace, root.path]);
  const cached = rootCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.skills;
  const skills = skillFiles(root.path).then(async files => {
    const candidates = await Promise.all(files.map(file => {
      const system = root.source === 'personal' && file.startsWith(path.join(personalSkillsRoot, '.system') + path.sep);
      return readSkill(file, system ? { ...root, source: 'system', sourceLabel: 'Codex 内置' } : root);
    }));
    return candidates.filter((skill): skill is SkillCandidate => !!skill);
  });
  rootCache.delete(key);
  rootCache.set(key, { expiresAt: Date.now() + 10_000, skills });
  if (rootCache.size > 64) rootCache.delete(rootCache.keys().next().value!);
  return skills;
}

export async function listCodexSkillCatalog(workspacePath: string, query = '') {
  const plugins = installedPluginRoots();
  const roots: SkillRoot[] = [
    ...(workspacePath ? ['.agents', '.codex'].map(dir => ({
      path: path.join(workspacePath, dir, 'skills'), source: 'project' as const, sourceLabel: '当前项目',
    })) : []),
    { path: personalSkillsRoot, source: 'personal', sourceLabel: '个人 Skill' },
    ...plugins.roots,
  ];
  const candidates = (await Promise.all(roots.map(readSkillRoot))).flat();
  const unique = new Map<string, SkillCandidate>();
  for (const skill of candidates) if (!unique.has(skill.invocation)) unique.set(skill.invocation, skill);
  const term = query.trim().toLowerCase();
  const sourceOrder: Record<AgentSkillOption['source'], number> = { project: 0, personal: 1, system: 2, plugin: 3 };
  const skills = [...unique.values()]
    .filter(skill => !term || [skill.invocation, skill.name, skill.description, skill.searchDescription, skill.sourceLabel]
      .join(' ').toLowerCase().includes(term))
    .sort((left, right) => sourceOrder[left.source] - sourceOrder[right.source] || left.invocation.localeCompare(right.invocation));
  return { skills, pluginDiscoveryPending: plugins.pending };
}

export async function listCodexSkills(workspacePath: string, query = ''): Promise<AgentSkillOption[]> {
  const { skills } = await listCodexSkillCatalog(workspacePath, query);
  return skills.map(({ searchDescription: _searchDescription, ...skill }) => skill);
}
