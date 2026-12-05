import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAgentAttachmentStore, maxAgentAttachmentBytes } from '../server/agent-attachments.js';
import { previewAgentArtifact } from '../server/agent-file-preview.js';

const onePixelPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZpQAAAABJRU5ErkJggg==';

test('Markdown 附件可以按原始 UTF-8 预览，拒绝被替换成链接的文件', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-attachment-preview-'));
  const store = await createAgentAttachmentStore(directory);
  try {
    const content = '# 复测报告\n\n**接口通过**';
    const attachment = await store.upload({ name: '复测报告.md', mimeType: 'text/markdown', data: Buffer.from(content).toString('base64') });
    const [{ filePath }] = await store.resolve([attachment.id]);
    assert.deepEqual(await previewAgentArtifact('', { path: filePath, name: attachment.name }, 0),
      { kind: 'markdown', content, truncated: false });
    const moved = path.join(directory, 'other.md');
    await fs.rename(filePath, moved);
    await fs.symlink(moved, filePath);
    await assert.rejects(store.resolve([attachment.id]), /附件文件已损坏/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 图片附件验证真实类型、隐藏本地路径并支持完整清理', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-attachments-test-'));
  const store = await createAgentAttachmentStore(directory);
  try {
    const uploaded = await store.upload({ name: '../截图.png', mimeType: 'image/png', data: onePixelPng });
    assert.equal(uploaded.name, '..截图.png');
    assert.equal(uploaded.mimeType, 'image/png');
    assert.match(uploaded.url, /^\/api\/agent-runtimes\/attachments\/[0-9a-f-]{36}$/);
    assert.equal(uploaded.url.includes(directory), false);

    const [resolved] = await store.resolve([uploaded.id]);
    assert.equal(resolved.attachment.id, uploaded.id);
    assert.equal((await fs.stat(resolved.filePath)).isFile(), true);
    assert.equal((await store.read(uploaded.id)).content.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

    await store.remove([uploaded.id]);
    await assert.rejects(store.read(uploaded.id), /ENOENT/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 图片附件拒绝声明类型与内容不一致的数据', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-attachments-spoof-test-'));
  const store = await createAgentAttachmentStore(directory);
  try {
    await assert.rejects(store.upload({ name: '伪装.png', mimeType: 'image/png', data: Buffer.from('not an image').toString('base64') }),
      /图片内容与文件类型不一致/);
    assert.deepEqual(await fs.readdir(directory), []);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 会话支持 XLSX 附件并拒绝伪装的表格文件', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-xlsx-test-'));
  const store = await createAgentAttachmentStore(directory);
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  try {
    const data = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]).toString('base64');
    const uploaded = await store.upload({ name: '数据.xlsx', mimeType, data });
    assert.equal(uploaded.name, '数据.xlsx');
    assert.equal(uploaded.mimeType, mimeType);
    assert.match((await store.resolve([uploaded.id]))[0].filePath, /\.xlsx$/);
    assert.deepEqual((await store.read(uploaded.id)).content, Buffer.from(data, 'base64'));
    await assert.rejects(store.upload({ name: '伪装.xlsx', mimeType, data: Buffer.from('not a workbook').toString('base64') }),
      /附件内容与文件类型不一致/);
    await assert.rejects(store.upload({ name: '伪装.zip', mimeType, data }), /附件内容与文件类型不一致/);
    await store.remove([uploaded.id]);
    await assert.rejects(store.read(uploaded.id), /ENOENT/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 会话也支持非 XLSX 文件，并保留文件扩展名供 Agent 读取', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-generic-file-test-'));
  const store = await createAgentAttachmentStore(directory);
  try {
    const data = Buffer.from('report content').toString('base64');
    const uploaded = await store.upload({ name: 'report.txt', mimeType: 'text/plain', data });
    assert.equal(uploaded.mimeType, 'text/plain');
    assert.match((await store.resolve([uploaded.id]))[0].filePath, /\.txt$/);
    assert.equal((await store.read(uploaded.id)).content.toString(), 'report content');
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('Agent 附件支持超过 10 MB 至 100 MB，超限拒绝且不遗留文件', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-large-attachment-test-'));
  const store = await createAgentAttachmentStore(directory);
  try {
    assert.equal(maxAgentAttachmentBytes, 100 * 1024 * 1024);
    for (const size of [10 * 1024 * 1024 + 1, maxAgentAttachmentBytes]) {
      const content = Buffer.alloc(size, 0xa5);
      content[0] = 0;
      content[size - 1] = 0xff;
      const uploaded = await store.upload({ name: 'large.bin', mimeType: 'application/octet-stream', data: content.toString('base64') });
      assert.equal(uploaded.size, size);
      const [resolved] = await store.resolve([uploaded.id]);
      assert.equal(resolved.attachment.size, size);
      assert.equal((await fs.readFile(resolved.filePath)).equals(content), true);
      const read = await store.read(uploaded.id);
      assert.equal(read.attachment.size, size);
      assert.equal(read.content.equals(content), true);
      await store.remove([uploaded.id]);
      await assert.rejects(store.read(uploaded.id), /ENOENT/);
      assert.deepEqual(await fs.readdir(directory), []);
    }
    await assert.rejects(store.upload({ name: 'too-large.bin', mimeType: 'application/octet-stream',
      data: Buffer.alloc(maxAgentAttachmentBytes + 1, 0xa5).toString('base64') }), /不能超过 100 MB/);
    assert.deepEqual(await fs.readdir(directory), []);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
