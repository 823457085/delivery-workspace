import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DeploymentImportCandidate, DeploymentImportPreview, DeploymentImportResult, DeploymentProject } from '../shared/deployments.js';
import { repositoryKey } from '../shared/system-catalog.js';
import type { createJenkinsDeployments } from './jenkins-deployments.js';
import type { createYunxiaoDeployments } from './yunxiao-deployments.js';

type Jenkins = Pick<Awaited<ReturnType<typeof createJenkinsDeployments>>, 'importInventory' | 'discoverJobs' | 'saveManualBinding'>;
type Cloud = Pick<Awaited<ReturnType<typeof createYunxiaoDeployments>>, 'links' | 'discoverPipelines' | 'saveManualBinding'>;
type RemotePipeline = Pick<DeploymentImportCandidate, 'provider' | 'name' | 'url'> & {
  repositories: string[]; environment?: string; organization?: string; jobFullName?: string;
};
const codeupProject = /^codeup\.aliyun\.com:([a-f0-9]{24})\//;
const environmentSuffix = /[\s._-]+(i18n-test|production|staging|release|prod|pre|pat|test|dev|uat|生产|预发布|测试|开发)$/i;
const commitSchema = z.object({ token: z.uuid(), ids: z.array(z.uuid()).min(1).max(500) }).strict();
const environmentKey = (row: Pick<DeploymentImportCandidate, 'provider' | 'projectId' | 'environment'>) =>
  JSON.stringify([row.provider, row.projectId, row.environment]);

function matchPipeline(pipeline: RemotePipeline, projects: DeploymentProject[]) {
  const eligible = pipeline.provider === 'yunxiao'
    ? projects.filter(project => codeupProject.exec(project.id)?.[1] === pipeline.organization)
    : projects;
  const keys = new Set(pipeline.repositories.map(value => repositoryKey(value.trim())).filter(Boolean));
  const exact = eligible.filter(project => keys.has(project.id.replace(':', '/')));
  if (exact.length === 1) return { project: exact[0], match: 'repository' as const };
  if (pipeline.repositories.length || pipeline.provider !== 'jenkins') return;
  const name = environmentSuffix.test('-' + pipeline.name) ? pipeline.jobFullName?.split('/').at(-2) || pipeline.name : pipeline.name;
  const baseName = name.replace(environmentSuffix, '').replace(/[\s._-]+(?:deploy|部署)$/i, '').toLowerCase();
  const exactName = eligible.filter(project => project.repository.split('/').at(-1)?.toLowerCase() === baseName);
  if (exactName.length === 1) return { project: exactName[0], match: 'name' as const };
}

export function createDeploymentImport(jenkins: Jenkins, cloud?: Cloud) {
  let current: { token: string; expires: number; candidates: DeploymentImportCandidate[] } | undefined;

  async function preview(): Promise<DeploymentImportPreview> {
    current = undefined;
    const { projects, bindings } = await jenkins.importInventory();
    const warnings: string[] = [];
    const native = await cloud?.links().catch(() => {
      warnings.push('已有云效关联无法读取，已跳过云效扫描。');
      return undefined;
    });
    const organizations = [...new Set(projects.flatMap(project => codeupProject.exec(project.id)?.[1] || []))];
    const [[jenkinsResult], cloudResults] = await Promise.all([
      Promise.allSettled([jenkins.discoverJobs()]),
      Promise.allSettled(cloud && native ? organizations.map(organization => cloud.discoverPipelines(organization)) : []),
    ]);
    const pipelines: RemotePipeline[] = [];
    if (jenkinsResult.status === 'fulfilled') {
      pipelines.push(...jenkinsResult.value.map(job => ({ provider: 'jenkins' as const, name: job.name, url: job.url,
        repositories: job.repositories || [], jobFullName: job.fullName })));
    } else warnings.push('读取 Jenkins 任务失败，请检查已保存的连接和任务读取权限。');
    if (cloud && !organizations.length) warnings.push('当前项目中没有 Codeup 仓库，无法确定云效组织。');
    for (const [index, result] of cloudResults.entries()) {
      if (result.status === 'rejected') {
        warnings.push('读取云效组织流水线失败，请检查个人令牌和组织权限。');
        continue;
      }
      const { pipelines: items, unreadable, truncated } = result.value;
      pipelines.push(...items.map(item => ({ ...item, provider: 'yunxiao' as const, organization: organizations[index] })));
      if (unreadable) warnings.push(`有 ${unreadable} 条云效流水线的代码源读取失败。`);
      if (truncated) warnings.push('云效组织扫描了前 300 条流水线。');
    }
    const candidates: DeploymentImportCandidate[] = [];
    const seen = new Set<string>();
    let unmatched = 0, existing = 0, conflicts = 0;
    for (const pipeline of pipelines) {
      const found = matchPipeline(pipeline, projects);
      if (!found) { unmatched++; continue; }
      const { project, match } = found;
      const label = pipeline.environment?.trim() || environmentSuffix.exec(pipeline.name)?.[1] || pipeline.name;
      const environment = label.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
      if (!environment) { unmatched++; continue; }
      const prior = pipeline.provider === 'jenkins'
        ? bindings.filter(item => item.projectId === project.id).map(item => ({ environment: item.environment, target: item.jobFullName }))
        : (native?.find(item => item.id === project.id)?.environments || []).map(item => ({ environment: item.environment, target: item.url }));
      if (prior.some(item => item.target === (pipeline.jobFullName || pipeline.url))) { existing++; continue; }
      if (prior.some(item => item.environment === environment)) { conflicts++; continue; }
      const key = JSON.stringify([pipeline.provider, project.id, pipeline.url]);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ id: randomUUID(), provider: pipeline.provider, projectId: project.id, projectName: project.name,
        environment, name: pipeline.jobFullName || pipeline.name, url: pipeline.url, match });
    }
    const counts = new Map<string, number>();
    for (const row of candidates) counts.set(environmentKey(row), (counts.get(environmentKey(row)) || 0) + 1);
    const unique = candidates.filter(row => counts.get(environmentKey(row)) === 1);
    if (unique.length > 500) warnings.push('一次最多可导入 500 条关联，导入后可再次扫描。');
    const token = randomUUID();
    current = { token, expires: Date.now() + 10 * 60_000, candidates: unique.slice(0, 500) };
    return { token, candidates: current.candidates, unmatched, existing, conflicts: conflicts + candidates.length - unique.length, warnings };
  }

  async function commit(raw: unknown): Promise<DeploymentImportResult> {
    const { token, ids } = commitSchema.parse(raw);
    if (!current || current.token !== token || current.expires < Date.now()) throw new Error('导入预览已过期或已提交，请重新扫描');
    const byId = new Map(current.candidates.map(row => [row.id, row]));
    if (new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) throw new Error('所选项目已变化，请重新扫描');
    current = undefined;
    const { projects } = await jenkins.importInventory();
    const result: DeploymentImportResult = { added: 0, failures: [] };
    for (const id of ids) {
      const row = byId.get(id)!;
      const project = projects.find(item => item.id === row.projectId);
      const input = { projectId: row.projectId, environment: row.environment, url: row.url };
      try {
        if (!project) throw new Error('项目已从工作台移除');
        if (row.provider === 'jenkins') await jenkins.saveManualBinding(input, true);
        else await cloud!.saveManualBinding(input, project, true);
        result.added++;
      } catch (error) {
        result.failures.push({ id, message: error instanceof Error ? error.message : '保存关联失败' });
      }
    }
    return result;
  }

  return { preview, commit };
}
