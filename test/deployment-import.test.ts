import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ProjectsData } from '../shared/hub.js';
import { createDeploymentImport } from '../server/deployment-import.js';
import { createJenkinsDeployments } from '../server/jenkins-deployments.js';
import { createYunxiaoDeployments } from '../server/yunxiao-deployments.js';

test('从已有双平台任务按仓库导入，预览无写入，已有配置与环境冲突受保护', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'deployment-import-'));
  const organization = 'a'.repeat(24);
  const web = 'gitlab.example.test:team/web', service = 'codeup.aliyun.com:' + organization + '/team/service';
  const projects = [
    { projectId: web, displayName: '网站', repository: 'team/web' },
    { projectId: service, displayName: '服务', repository: organization + '/team/service' },
    { projectId: 'github.example.test:other/web', displayName: '同名网站', repository: 'other/web' },
  ] as ProjectsData['projects'];
  const job = (name: string, repo?: string) => ({ name, fullName: name, buildable: true, ...(repo ? { scm: { userRemoteConfigs: [{ url: repo }] } } : {}) });
  const jobs = [
    { ...job('website-deploy-test'), lastSuccessfulBuild: { actions: [null, { remoteUrls: ['git@gitlab.example.test:team/web.git'] }] } },
    job('website-deploy-pre', 'git@gitlab.example.test:team/web.git'),
    job('web-dev'),
    job('website-deploy-prod', 'https://wrong.example.test/team/web.git'),
  ];
  const jenkins = await createJenkinsDeployments(directory, {
    credentialsPath: path.join(directory, 'jenkins-fixture.json'), readProjects: async () => ({ projects }), pollIntervalMs: 0,
    fetcher: async (url, init) => {
      assert.notEqual(init?.method, 'POST');
      const parsed = new URL(String(url));
      assert.equal(parsed.origin, 'https://jenkins.example.test');
      if (parsed.pathname === '/api/json') return Response.json({ jobs });
      return Response.json(jobs.find(row => parsed.pathname === '/job/' + row.name + '/api/json'));
    },
  });
  const cloud = await createYunxiaoDeployments(directory, { pollIntervalMs: 0, fetcher: async (url, init) => {
    assert.equal(init?.method, 'GET');
    const parsed = new URL(String(url));
    assert.ok(parsed.pathname.includes('/organizations/' + organization + '/pipelines'));
    if (parsed.pathname.endsWith('/pipelines')) {
      assert.equal(parsed.searchParams.get('perPage'), '30');
      if (parsed.searchParams.get('page') === '1') {
        return Response.json([], { headers: { 'x-next-page': '2' } });
      }
      assert.equal(parsed.searchParams.get('page'), '2');
      return Response.json([{ pipelineId: 1234, pipelineName: '服务-生产' }]);
    }
    return Response.json({ id: 1234, envName: '生产', pipelineConfig: { sources: [
      { data: { repo: 'https://codeup.aliyun.com/' + organization + '/team/service.git' } },
    ] } });
  } });
  t.after(async () => { await Promise.all([jenkins.close(), cloud.close()]); await fs.rm(directory, { recursive: true, force: true }); });
  await jenkins.saveConfig({ baseUrl: 'https://jenkins.example.test', username: 'fixture', token: 'fixture-secret' });
  await cloud.saveConfig({ token: 'fixture-secret' });
  await jenkins.saveBinding({ projectId: web, environment: 'test', jobFullName: 'website-deploy-pre' });

  const importer = createDeploymentImport(jenkins, cloud);
  const preview = await importer.preview();
  assert.equal(preview.unmatched, 2);
  assert.equal(preview.existing, 1);
  assert.equal(preview.conflicts, 1);
  assert.deepEqual(preview.candidates.map(({ provider, projectId, environment, match }) => ({ provider, projectId, environment, match })),
    [{ provider: 'yunxiao', projectId: service, environment: '生产', match: 'repository' }]);
  assert.deepEqual(await cloud.links(), []);
  await assert.rejects(importer.commit({ token: preview.token, ids: [randomUUID()] }), /重新扫描/);
  assert.deepEqual(await importer.commit({ token: preview.token, ids: [preview.candidates[0].id] }), { added: 1, failures: [] });
  await assert.rejects(importer.commit({ token: preview.token, ids: [preview.candidates[0].id] }), /已提交/);
  assert.equal((await cloud.links())[0].id, service);
  assert.equal((await jenkins.importInventory()).bindings[0].jobFullName, 'website-deploy-pre');
  assert.equal((await importer.preview()).existing, 2);
});

test('云效缺少权限时 Jenkins 仍可预览并保存唯一的名称匹配', async () => {
  const item = { id: 'gitlab.example.test:team/portal', name: '门户', repository: 'team/portal', paths: [], branches: [] };
  const saved: unknown[] = [];
  const jenkins = {
    importInventory: async () => ({ projects: [item], bindings: [] }),
    discoverJobs: async () => [{ fullName: 'portal/test', name: 'test', url: 'https://jenkins.example.test/job/portal/job/test/', buildable: true, parameters: [] }],
    saveManualBinding: async (row: unknown, onlyNew?: boolean) => {
      assert.equal(onlyNew, true); saved.push(row); return { id: randomUUID(), projectId: item.id, environment: 'test', jobFullName: 'portal/test' };
    },
  };
  const importer = createDeploymentImport(jenkins, {
    links: async () => { throw new Error('unreadable'); },
    discoverPipelines: async () => assert.fail('cloud discovery unavailable'),
    saveManualBinding: async () => assert.fail('no cloud writes'),
  });
  const preview = await importer.preview();
  assert.equal(preview.candidates[0].match, 'name');
  assert.match(preview.warnings[0], /跳过云效/);
  assert.deepEqual(await importer.commit({ token: preview.token, ids: [preview.candidates[0].id] }), { added: 1, failures: [] });
  assert.equal(saved.length, 1);
});
