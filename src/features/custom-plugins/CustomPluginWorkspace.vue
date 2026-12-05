<script setup lang="ts">
import PluginApplicationFrame from './PluginApplicationFrame.vue';
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { ArrowLeft, Code2, Download, ExternalLink, Eye, Link2, Pencil, Plus, Quote, Save, Search, Settings2, Trash2, X } from '@lucide/vue';
import { useIntegrationPlugins } from '../../plugins/runtime';
import { pluginRequest } from './api';
import { agentWorkspaceContext } from '../../shared/agent-workspace-context';
import { normalizePluginTags, type CustomPluginField, type CustomPluginInfo, type PluginRecord } from '../../../shared/custom-plugins';
import { dateTime, safeUrl } from '../../shared/format';
import PageHeading from '../../shared/ui/PageHeading.vue';
import { formatQuoteReply, stripMarkdownToPlainText } from '../agent-workbench/conversation-outline';
const AgentMarkdown = defineAsyncComponent(() => import('../agent-workbench/AgentMarkdown.vue'));
const PluginJiraDialog = defineAsyncComponent(() => import('./PluginJiraDialog.vue'));

defineProps<{ dedicated?: boolean }>();

const integrations = useIntegrationPlugins();
const route = useRoute(), router = useRouter(), workspace = inject(agentWorkspaceContext, undefined);
const plugins = ref<CustomPluginInfo[]>([]), items = ref<(PluginRecord & { version: string })[]>([]), busy = ref(false), query = ref(''), status = ref(''), activeTag = ref('');
const id = computed(() => typeof route.query.plugin === 'string' ? route.query.plugin : ''), plugin = computed(() => plugins.value.find(p => p.manifest.id === id.value));
const selected = ref<PluginRecord & { version: string }>(), form = ref<Record<string, string>>({}), tagDrafts = ref<Record<string, string>>({}), editing = ref(false), detail = ref<any>();
const sourceMode = ref(false), article = ref<HTMLElement>(), selectedText = ref('');
const previewDraft = ref(false);
const selectionAnchor = ref<{ left: number; top: number; above: boolean }>();
const jiraOpen = ref(false), jiraMode = ref<'jira.link' | 'jira.create'>('jira.link');
const applicationFrame = ref<{ reload(): Promise<void> }>();
async function refreshWorkspace() { if (plugin.value?.manifest.page.kind === 'application') await applicationFrame.value?.reload(); else await run(load); }
const writable = computed(() => !!plugin.value?.grants.includes(plugin.value.manifest.records.storage === 'private' ? 'storage.write' : 'workspace.todos.write'));
const statusField = computed(() => plugin.value?.manifest.records.fields.find(f => f.key === 'status' && f.type === 'select'));
const tagFields = computed(() => plugin.value?.manifest.records.fields.filter(f => f.type === 'tags') || []);
const urlFields = computed(() => plugin.value?.manifest.records.fields.filter(f => f.type === 'url') || []);
const checkboxFields = computed(() => plugin.value?.manifest.records.fields.filter(f => f.type === 'checkbox') || []);
const fields = computed(() => plugin.value?.manifest.records.fields || []);
const titleField = computed(() => fields.value.find(f => f.key === 'title'));
const bodyField = computed(() => fields.value.find(f => f.key === 'details' && (f.type === 'text' || f.type === 'textarea')) || fields.value.find(f => f.type === 'textarea'));
const recordValues = computed(() => editing.value ? form.value : selected.value?.values ?? {});
const bodyText = computed(() => recordValues.value[bodyField.value?.key || ''] || '');
const metadataFields = computed(() => fields.value.filter(f => f.key !== 'title' && f.key !== bodyField.value?.key));
const extraFields = computed(() => metadataFields.value.filter(f => recordValues.value[f.key]));
const inlineEditing = computed(() => editing.value && !previewDraft.value);
const canSwitchView = computed(() => !!bodyField.value || extraFields.value.some(field => field.type === 'textarea'));
const previewOption = { value: 'preview', label: '预览', icon: Eye };
const readViews = [previewOption, { value: 'source', label: '源码', icon: Code2 }];
const draftViews = [previewOption, { value: 'edit', label: '编辑', icon: Pencil }];
const recordView = computed({
  get() {
    if (editing.value) return previewDraft.value ? 'preview' : 'edit';
    return sourceMode.value ? 'source' : 'preview';
  },
  set(view) {
    if (editing.value) previewDraft.value = view === 'preview';
    else sourceMode.value = view === 'source';
  },
});
const commandIcons = { 'jira.link': Link2, 'jira.create': Plus, 'conversation.context': Quote };
const quoteCommand = computed(() => plugin.value?.manifest.commands.find(c => c.action === 'conversation.context'));
const jiraCommands = computed(() => plugin.value?.manifest.commands.filter(c => c.action.startsWith('jira.')) || []);

const allTags = computed(() => {
  if (!tagFields.value.length) return [];
  const collected = new Set<string>();
  for (const item of items.value) {
    for (const field of tagFields.value) {
      for (const tag of normalizePluginTags(item.values[field.key] || '')) collected.add(tag);
    }
  }
  return [...collected].slice(0, 40);
});

const filtered = computed(() => items.value.filter(item => {
  if (status.value && item.values.status !== status.value) return false;
  if (activeTag.value && !tagFields.value.some(field => normalizePluginTags(item.values[field.key] || '').includes(activeTag.value))) return false;
  if (query.value && !Object.values(item.values).join(' ').toLowerCase().includes(query.value.toLowerCase())) return false;
  return true;
}));

const recordExcerpts = computed(() => new Map(items.value.map(item => {
  const body = item.values[bodyField.value?.key ?? ''] || '';
  const excerpt = body.slice(0, 800)
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[^\n]*|(?![\s\S]))/gm, '')
    .replace(/^[ \t]*\|.*$/gm, '')
    .replace(/^[ \t]*(?:[-+*]|\d+[.)])[ \t]+/gm, '');
  return [item.id, stripMarkdownToPlainText(excerpt).replace(/\s+/g, ' ').slice(0, 140)];
})));

async function run(work: () => Promise<void>) {
  busy.value = true;
  try { await work(); } catch (e) { ElMessage.error(e instanceof Error ? e.message : '插件操作失败'); } finally { busy.value = false; }
}

async function load(preferredRecord = selected.value?.id) {
  const current = id.value;
  const available = await pluginRequest();
  if (current !== id.value) return;
  plugins.value = available.plugins;
  items.value = [];
  detail.value = undefined;
  selected.value = undefined;
  editing.value = false;
  if (plugin.value?.enabled && plugin.value.manifest.page.kind !== 'application') {
    const result = await pluginRequest(`${current}/records`);
    if (current !== id.value) return;
    items.value = result.items;
    const record = items.value.find(item => item.id === (preferredRecord || route.query.record));
    if (record) await select(record);
    else {
      if (route.query.record) ElMessage.warning('事项已删除或不存在，历史会话中的快照仍可查看');
      if (items.value[0]) await select(items.value[0]);
    }
  }
}

async function select(record: PluginRecord & { version: string }) {
  selected.value = record;
  detail.value = undefined;
  editing.value = false;
  sourceMode.value = false;
  selectedText.value = '';
  const current = id.value;
  const result = await pluginRequest(`${current}/record?id=${record.id}`);
  if (current === id.value && selected.value?.id === record.id) detail.value = result;
}

function focusEditor(field: 'title' | 'body') {
  void nextTick(() => article.value?.querySelector<HTMLElement>(`.record-${field}-input textarea, .record-${field}-input input`)?.focus({ preventScroll: true }));
}

function edit(field: 'title' | 'body' = 'body') {
  if (!writable.value || busy.value || editing.value || !selected.value) return;
  const record = selected.value;
  tagDrafts.value = {};
  form.value = Object.fromEntries(fields.value.map(field => [
    field.key,
    record.values[field.key] ?? field.default,
  ]));
  selectedText.value = '';
  previewDraft.value = false;
  editing.value = true;
  focusEditor(bodyField.value ? field : 'title');
}

function choose(record: PluginRecord & { version: string }) {
  if (!busy.value && !editing.value && selected.value?.id !== record.id) void run(() => select(record));
}

function editPreview(event: MouseEvent) {
  if (!(event.target instanceof Element) || event.target.closest('a, button, input, select, textarea')) return;
  edit(event.target.closest('.record-title') ? 'title' : 'body');
}

function keepTitleSingleLine(event: KeyboardEvent) {
  if (!event.isComposing && !event.metaKey && !event.ctrlKey) event.preventDefault();
}

function visibleArticleBounds(element: HTMLElement) {
  const bounds = { top: 0, bottom: window.innerHeight, left: 0, right: document.documentElement.clientWidth };
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowY, overflowX } = getComputedStyle(parent);
    if (overflowY === 'visible' && overflowX === 'visible') continue;
    const box = parent.getBoundingClientRect();
    if (overflowY !== 'visible') {
      const top = box.top + parent.clientTop;
      bounds.top = Math.max(bounds.top, top);
      bounds.bottom = Math.min(bounds.bottom, top + parent.clientHeight);
    }
    if (overflowX !== 'visible') {
      const left = box.left + parent.clientLeft;
      bounds.left = Math.max(bounds.left, left);
      bounds.right = Math.min(bounds.right, left + parent.clientWidth);
    }
  }
  return bounds;
}

function readSelection() {
  const currentArticle = article.value;
  const selection = window.getSelection();
  if (!selection?.anchorNode || !selection.focusNode || selection.isCollapsed || editing.value
    || !currentArticle?.contains(selection.anchorNode) || !currentArticle.contains(selection.focusNode)) {
    selectedText.value = '';
    return;
  }
  selectedText.value = selection.toString().trim();
  if (!selectedText.value || !quoteCommand.value || !workspace || !allowed('conversation.context')) return;
  const bounds = visibleArticleBounds(currentArticle);
  const rect = Array.from(selection.getRangeAt(0).getClientRects()).reverse()
    .find(rect => rect.width > 0 && Math.max(rect.left, bounds.left) < Math.min(rect.right, bounds.right)
      && Math.max(rect.top, bounds.top) < Math.min(rect.bottom, bounds.bottom));
  if (!rect) {
    selectionAnchor.value = undefined;
    return;
  }
  const center = (Math.max(rect.left, bounds.left) + Math.min(rect.right, bounds.right)) / 2;
  const above = rect.bottom + 42 > bounds.bottom;
  selectionAnchor.value = {
    left: Math.max(100, Math.min(window.innerWidth - 100, center)),
    top: above ? rect.top - 6 : rect.bottom + 6,
    above,
  };
}

function repositionSelection() { if (selectedText.value) readSelection(); }

async function cancelEdit() {
  editing.value = false;
  if (!selected.value && items.value[0]) await run(() => select(items.value[0]!));
}

function fieldLabel(field: CustomPluginField, value: string) {
  if (field.type === 'select') return field.options?.find(option => option.value === value)?.label || value;
  if (field.type === 'checkbox') return value === 'true' ? '是' : '否';
  return value;
}

function add() {
  selected.value = undefined;
  detail.value = undefined;
  tagDrafts.value = {};
  form.value = Object.fromEntries((plugin.value?.manifest.records.fields || []).map(field => [
    field.key,
    field.type === 'checkbox' ? (field.default === 'true' ? 'true' : 'false') : field.default,
  ]));
  previewDraft.value = false;
  editing.value = true;
  focusEditor('title');
}

function fieldTags(key: string) {
  return normalizePluginTags(form.value[key] || '');
}

function appendTag(field: CustomPluginField) {
  const raw = (tagDrafts.value[field.key] || '').trim();
  if (!raw) return;
  const merged = normalizePluginTags([form.value[field.key] || '', raw].filter(Boolean).join(', '));
  form.value[field.key] = merged.join(', ');
  tagDrafts.value[field.key] = '';
}

function removeTag(key: string, target: string) {
  form.value[key] = fieldTags(key).filter(tag => tag !== target).join(', ');
}

function recordTags(record: PluginRecord) {
  return [...new Set(tagFields.value.flatMap(field => normalizePluginTags(record.values[field.key] || '')))].slice(0, 6);
}

function firstSafeRecordUrl(record: PluginRecord) {
  for (const field of urlFields.value) {
    const valid = safeUrl(record.values[field.key] || '');
    if (valid) return { label: field.label, href: valid };
  }
  return undefined;
}

function escapeCsvCell(value: string) {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
}

function exportRecords(format: 'json' | 'csv') {
  if (!plugin.value || !filtered.value.length) return;
  const fields = plugin.value.manifest.records.fields;
  let content = '';
  let mime = 'application/json;charset=utf-8';
  if (format === 'json') {
    content = JSON.stringify(filtered.value.map(({ version: _version, ...item }) => item), null, 2) + '\n';
  } else {
    mime = 'text/csv;charset=utf-8';
    const header = ['id', ...fields.map(f => f.label), 'createdAt', 'updatedAt'].map(escapeCsvCell).join(',');
    const rows = filtered.value.map(item => [
      item.id,
      ...fields.map(f => item.values[f.key] || ''),
      item.createdAt,
      item.updatedAt,
    ].map(escapeCsvCell).join(','));
    content = '\uFEFF' + [header, ...rows].join('\n') + '\n';
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${plugin.value.manifest.id}-${new Date().toISOString().slice(0, 10)}.${format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function save() {
  if (busy.value || !editing.value || !writable.value) return;
  for (const field of tagFields.value) appendTag(field);
  await run(async () => {
    const saved = await pluginRequest(`${id.value}/save`, {
      ...(selected.value ? { id: selected.value.id, expectedVersion: selected.value.version } : {}),
      values: form.value,
    });
    await load(saved.id);
    ElMessage.success('事项已保存');
  });
}

async function remove() {
  if (!selected.value) return;
  try { await ElMessageBox.confirm('删除该事项？历史会话快照和 Jira 关联记录将保留，远端任务不受影响。', '删除事项', { type: 'warning' }); } catch { return; }
  await run(async () => {
    await pluginRequest(`${id.value}/delete`, { id: selected.value!.id, expectedVersion: selected.value!.version });
    await router.replace({ query: { ...route.query, record: undefined } });
    await load();
  });
}

async function command(action: string, text = '') {
  if (!selected.value) return;
  if (action === 'conversation.context') {
    if (!workspace || !allowed(action)) return;
    await run(async () => {
      const result = await pluginRequest(`${id.value}/context`, { recordId: selected.value!.id });
      workspace.compose(text ? formatQuoteReply(text, result.prompt, 2400) : result.prompt);
    });
  } else {
    jiraMode.value = action as typeof jiraMode.value;
    jiraOpen.value = true;
  }
}

function allowed(action: string) {
  if (action.startsWith('jira.') && !integrations.capability(action === 'jira.create' ? 'issues.write' : 'issues.read')) return false;
  return !!plugin.value?.grants.includes(action === 'jira.link' ? 'jira.read' : action as any);
}

async function updated() {
  if (selected.value) await run(async () => { detail.value = await pluginRequest(`${id.value}/record?id=${selected.value!.id}`); });
}

async function reconcileJiraOperation(ticketId: string, outcome: 'auto' | 'linked' | 'not_created') {
  if (!selected.value) return;
  let issueKey: string | undefined;
  if (outcome === 'linked') {
    try {
      const prompt = await ElMessageBox.prompt('请输入已在 Jira 确认创建的任务编号（如 DEMO-123），系统将只读校验后关联并解除锁定：', '关联已创建任务', {
        confirmButtonText: '核对并关联',
        cancelButtonText: '取消',
        inputPlaceholder: 'DEMO-123',
        inputPattern: /^\s*[A-Za-z][A-Za-z0-9_]*-\d+\s*$/,
        inputErrorMessage: '请输入有效的 Jira 编号，例如 DEMO-123',
      });
      issueKey = prompt.value.trim().toUpperCase();
    } catch { return; }
  } else if (outcome === 'not_created') {
    try {
      await ElMessageBox.confirm('确认已在 Jira 核实该事项并未创建？确认后只解除本地创建锁，不会自动重发写请求。', '确认未创建并解锁', {
        type: 'warning',
        confirmButtonText: '确认未创建，解锁',
        cancelButtonText: '取消',
      });
    } catch { return; }
  }
  await run(async () => {
    const result = await pluginRequest(`${id.value}/jira-reconcile`, {
      ticketId,
      outcome,
      ...(issueKey ? { issueKey } : {}),
      confirmed: true,
    });
    detail.value = await pluginRequest(`${id.value}/record?id=${selected.value!.id}`);
    if (result.status === 'done') ElMessage.success(result.message || '已关联并解除锁定');
    else if (result.status === 'failed') ElMessage.success(result.message || '已解锁，可重新预览创建');
    else ElMessage.info(result.message || '仍待人工核对');
  });
}

watch(id, () => { selected.value = undefined; query.value = ''; status.value = ''; activeTag.value = ''; void run(load); });
watch(sourceMode, () => { selectedText.value = ''; });
watch(() => route.query.record, recordId => {
  if (!recordId || recordId === selected.value?.id) return;
  const record = items.value.find(item => item.id === recordId);
  if (record) void run(() => select(record));
});
onMounted(() => {
  document.addEventListener('selectionchange', readSelection);
  window.addEventListener('scroll', repositionSelection, { capture: true, passive: true });
  window.addEventListener('resize', repositionSelection);
  void run(load);
});
onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', readSelection);
  window.removeEventListener('scroll', repositionSelection, true);
  window.removeEventListener('resize', repositionSelection);
});
</script>

<template>
  <div class="plugin-workspace">
    <PageHeading
      :title="dedicated && plugin ? plugin.manifest.page.title : '功能插件中心'"
      :description="dedicated && plugin ? plugin.manifest.description : '集中管理自定义业务台账插件与内置模块启停，按需精简左侧菜单结构。'"
      :loading="busy"
      @refresh="refreshWorkspace"
    >
      <el-button v-if="id" :icon="ArrowLeft" @click="router.push({ query: { view: 'settings', settingsTab: 'plugins' } })">返回插件中心</el-button>
      <el-button :icon="Settings2" @click="router.push({ query: { view: 'settings', settingsTab: 'plugins' } })">连接与凭据设置</el-button>
    </PageHeading>

    <div v-if="!dedicated && plugins.length" class="toolbar">
      <el-select
        :model-value="id"
        placeholder="切换到已安装的自定义插件工作区…"
        clearable
        @change="$event ? router.push({ query: { view: 'plugins', plugin: $event } }) : router.push({ query: { view: 'settings', settingsTab: 'plugins' } })"
      >
        <el-option v-for="p in plugins" :key="p.manifest.id" :value="p.manifest.id" :label="p.manifest.name + (p.enabled ? '' : '（已停用）')" />
      </el-select>
    </div>

    <el-skeleton v-if="busy && !plugin" :rows="3" animated />
    <el-empty v-else-if="!plugin || !plugin.enabled" :description="id ? '插件已停用或移除，历史引用快照仍保留在会话中' : '请先在插件中心添加或启用插件'" />
    <PluginApplicationFrame v-else-if="plugin.manifest.page.kind === 'application'" ref="applicationFrame" :key="plugin.manifest.id" :plugin-id="plugin.manifest.id" />
    <div v-else class="record-browser">
      <div v-if="!dedicated" class="record-browser-intro">
        <h2>{{ plugin.manifest.page.title }}</h2>
        <p>{{ plugin.manifest.description }}</p>
      </div>

      <div class="toolbar plugin-record-filters">
        <el-input v-model="query" :prefix-icon="Search" placeholder="搜索事项标题、正文或标签" clearable @keydown.esc="query = ''" />
        <el-select v-if="statusField" v-model="status" placeholder="全部状态" clearable>
          <el-option v-for="o in statusField.options" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <el-select v-if="allTags.length" v-model="activeTag" placeholder="按标签筛选" clearable>
          <el-option v-for="tag in allTags" :key="tag" :label="tag" :value="tag" />
        </el-select>
        <el-dropdown v-if="filtered.length" trigger="click" @command="exportRecords($event)">
          <el-button :icon="Download" :disabled="busy">导出 ({{ filtered.length }})</el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="csv">导出为 CSV 表格</el-dropdown-item>
              <el-dropdown-item command="json">导出为 JSON 备份</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button type="primary" :icon="Plus" :disabled="!writable || busy || editing" @click="add">新增事项</el-button>
      </div>

      <div class="records-layout">
        <div class="record-list" aria-label="事项列表">
          <el-empty v-if="!filtered.length" description="暂无匹配事项" :image-size="50" />
          <div
            v-for="item in filtered"
            :key="item.id"
            role="button"
            tabindex="0"
            class="record-row"
            :class="{ active: selected?.id === item.id }"
            :aria-pressed="selected?.id === item.id"
            :aria-disabled="editing || busy"
            @click="choose(item)"
            @dblclick="selected?.id === item.id && editPreview($event)"
            @keydown.enter.self.prevent="choose(item)"
            @keydown.space.self.prevent="choose(item)"
          >
            <div class="record-row-head">
              <strong :title="item.values.title">{{ item.values.title }}</strong>
              <span v-if="statusField && item.values.status" class="record-status-pill">
                {{ statusField.options?.find(o => o.value === item.values.status)?.label || '' }}
              </span>
            </div>
            <p v-if="recordExcerpts.get(item.id)" class="record-excerpt">{{ recordExcerpts.get(item.id) }}</p>
            <div v-if="recordTags(item).length || checkboxFields.length || firstSafeRecordUrl(item)" class="record-badges">
              <span v-for="tag in recordTags(item)" :key="tag" class="record-tag">#{{ tag }}</span>
              <span
                v-for="check in checkboxFields.filter(f => item.values[f.key] === 'true')"
                :key="check.key"
                class="record-check-pill"
              >
                ✓ {{ check.label }}
              </span>
              <a
                v-if="firstSafeRecordUrl(item)"
                :href="firstSafeRecordUrl(item)!.href"
                target="_blank"
                rel="noopener noreferrer"
                class="record-url-link"
                @click.stop
              >
                <ExternalLink :size="11" /> {{ firstSafeRecordUrl(item)!.label }}
              </a>
            </div>
            <small>{{ dateTime(item.updatedAt) }}</small>
          </div>
        </div>

        <section v-if="selected || editing" class="record-editor" aria-label="事项详情">
          <div v-if="editing || canSwitchView || quoteCommand || writable" class="record-toolbar" @keydown.meta.enter.prevent="save" @keydown.ctrl.enter.prevent="save">
            <el-segmented
              v-if="editing || canSwitchView"
              v-model="recordView"
              class="record-view-switch"
              size="small"
              :aria-label="editing ? '草稿显示方式' : '正文显示方式'"
              :options="editing ? draftViews : readViews"
            >
              <template #default="{ item }">
                <span class="record-view-label"><component :is="item.icon" :size="13" aria-hidden="true" />{{ item.label }}</span>
              </template>
            </el-segmented>
            <div v-if="editing" class="record-actions">
              <el-button size="small" :icon="X" :disabled="busy" @click="cancelEdit">取消编辑</el-button>
              <el-button size="small" type="primary" :icon="Save" :disabled="busy || !writable" @click="save">保存事项</el-button>
            </div>
            <div v-else-if="quoteCommand || writable" class="record-actions">
              <el-button v-if="quoteCommand" size="small" :icon="Quote" :disabled="busy || !workspace || !allowed('conversation.context')" @click="command('conversation.context')">{{ quoteCommand.label }}</el-button>
              <el-button v-if="writable" size="small" :icon="Pencil" :disabled="busy" @click="edit()">编辑</el-button>
              <el-button v-if="writable" size="small" :icon="Trash2" text :disabled="busy" @click="remove">删除</el-button>
            </div>
          </div>
          <el-form label-position="top" :disabled="editing && (busy || !writable)" @submit.prevent @keydown.meta.enter.prevent="save" @keydown.ctrl.enter.prevent="save">
            <article ref="article" :key="selected?.id || 'new'" class="record-article" @dblclick="editPreview">
              <h2 class="record-title">
                <el-input
                  v-if="inlineEditing && titleField"
                  class="record-inline-input record-title-input"
                  :model-value="form[titleField.key]"
                  type="textarea"
                  autosize
                  :aria-label="titleField.label"
                  :maxlength="titleField.maxLength"
                  :placeholder="titleField.label"
                  @update:model-value="form[titleField.key] = $event.replace(/[\r\n]+/g, ' ')"
                  @keydown.enter="keepTitleSingleLine"
                />
                <template v-else>{{ recordValues.title }}</template>
              </h2>
              <template v-if="bodyField">
                <el-input
                  v-if="inlineEditing"
                  v-model="form[bodyField.key]"
                  class="record-inline-input record-body-input"
                  :type="bodyField.type === 'textarea' ? 'textarea' : 'text'"
                  :autosize="{ minRows: 3 }"
                  :aria-label="bodyField.label"
                  :maxlength="bodyField.maxLength"
                  :placeholder="bodyField.label"
                />
                <pre v-else-if="!editing && sourceMode && bodyText" class="record-source">{{ bodyText }}</pre>
                <AgentMarkdown v-else-if="bodyText" :source="bodyText" :render-business-cards="false" />
                <p v-else class="record-muted">暂无正文</p>
              </template>
              <dl v-if="!inlineEditing && extraFields.length" class="record-fields">
                <template v-for="field in extraFields" :key="field.key">
                  <dt>{{ field.label }}</dt>
                  <dd>
                    <a v-if="field.type === 'url' && safeUrl(recordValues[field.key])" :href="safeUrl(recordValues[field.key])" target="_blank" rel="noopener noreferrer">{{ recordValues[field.key] }}</a>
                    <pre v-else-if="field.type === 'textarea' && !editing && sourceMode" class="record-source">{{ recordValues[field.key] }}</pre>
                    <AgentMarkdown v-else-if="field.type === 'textarea'" :source="recordValues[field.key]" :render-business-cards="false" />
                    <span v-else>{{ fieldLabel(field, recordValues[field.key]) }}</span>
                  </dd>
                </template>
              </dl>
              <div v-if="inlineEditing && metadataFields.length" class="record-metadata">
                <el-form-item v-for="field in metadataFields" :key="field.key" :label="field.label" :required="field.required">
                  <el-select v-if="field.type === 'select'" v-model="form[field.key]" clearable>
                    <el-option v-for="o in field.options" :key="o.value" :value="o.value" :label="o.label" />
                  </el-select>
                  <el-date-picker
                    v-else-if="field.type === 'date'"
                    v-model="form[field.key]"
                    type="date"
                    value-format="YYYY-MM-DD"
                    @clear="form[field.key] = ''"
                  />
                  <el-switch
                    v-else-if="field.type === 'checkbox'"
                    :model-value="form[field.key] === 'true'"
                    active-text="是"
                    inactive-text="否"
                    @change="form[field.key] = $event ? 'true' : 'false'"
                  />
                  <div v-else-if="field.type === 'tags'" class="tags-editor">
                    <div v-if="fieldTags(field.key).length" class="tags-chips">
                      <el-tag
                        v-for="tag in fieldTags(field.key)"
                        :key="tag"
                        size="small"
                        closable
                        @close="removeTag(field.key, tag)"
                      >
                        {{ tag }}
                      </el-tag>
                    </div>
                    <el-input
                      v-model="tagDrafts[field.key]"
                      placeholder="输入标签后按回车，或以逗号分隔"
                      @keydown.enter.prevent="appendTag(field)"
                      @blur="appendTag(field)"
                    />
                  </div>
                  <div v-else-if="field.type === 'url'" class="url-editor">
                    <el-input v-model="form[field.key]" type="url" placeholder="https://..." :maxlength="field.maxLength" />
                    <a v-if="safeUrl(form[field.key])" :href="safeUrl(form[field.key])" target="_blank" rel="noopener noreferrer">
                      <ExternalLink :size="13" /> 打开
                    </a>
                  </div>
                  <el-input
                    v-else-if="field.type === 'number'"
                    v-model="form[field.key]"
                    inputmode="decimal"
                    placeholder="输入数值"
                    :maxlength="field.maxLength"
                  />
                  <el-input
                    v-else
                    v-model="form[field.key]"
                    :type="field.type === 'textarea' ? 'textarea' : 'text'"
                    :rows="4"
                    :maxlength="field.maxLength"
                  />
                </el-form-item>
              </div>
            </article>
          </el-form>

          <div v-if="selected && (jiraCommands.length || detail?.links?.length || detail?.citations?.length || detail?.operations?.length)" class="record-associations">
            <h3 v-if="jiraCommands.length || detail?.links?.length || detail?.operations?.length">关联的 Jira 任务</h3>
            <p v-if="jiraCommands.length && !integrations.capability('issues.read')">
              任务提供者未接入或不可用，请在插件管理中启用并配置。
            </p>
            <p v-if="editing && jiraCommands.length">关联操作使用已保存的事项内容。</p>
            <div v-if="jiraCommands.length" class="record-actions">
              <el-button
                v-for="c in jiraCommands"
                :key="c.id"
                :icon="commandIcons[c.action]"
                size="small"
                :disabled="busy || !allowed(c.action)"
                @click="command(c.action)"
              >
                {{ c.label }}
              </el-button>
            </div>
            <p v-for="link in detail?.links" :key="link.url">
              <a :href="link.url" target="_blank" rel="noopener">{{ link.key }} · {{ link.summary }}</a>
            </p>
            <div
              v-for="operation in detail?.operations?.filter((o: any) => ['unknown', 'sending'].includes(o.status))"
              :key="operation.id"
              class="unknown-operation-box"
              role="status"
            >
              <p>{{ operation.message || 'Jira 创建正在处理，请勿重复提交' }}</p>
              <small v-if="operation.marker">核对标记：<code>{{ operation.marker }}</code></small>
              <div v-if="operation.status === 'unknown' && allowed('jira.create')" class="toolbar">
                <el-button size="small" type="primary" plain :icon="Search" :disabled="busy" @click="reconcileJiraOperation(operation.id, 'auto')">自动回读核对</el-button>
                <el-button size="small" :icon="Link2" :disabled="busy" @click="reconcileJiraOperation(operation.id, 'linked')">填入已创建编号</el-button>
                <el-button size="small" :icon="X" :disabled="busy" @click="reconcileJiraOperation(operation.id, 'not_created')">确认未创建并解锁</el-button>
              </div>
            </div>
            <h3 v-if="detail?.citations?.length">会话引用来源</h3>
            <p v-for="citation in detail?.citations" :key="citation.runId">
              <a :href="citation.url">{{ citation.title }}</a> · {{ dateTime(citation.createdAt) }}
            </p>
          </div>
          <Teleport to="body">
            <div
              v-if="!editing && selectedText && selectionAnchor && quoteCommand && workspace && allowed('conversation.context')"
              class="record-selection-action"
              :class="{ 'record-selection-above': selectionAnchor.above }"
              :style="{ left: `${selectionAnchor.left}px`, top: `${selectionAnchor.top}px` }"
            >
              <el-button size="small" type="primary" :icon="Quote" :disabled="busy" @mousedown.prevent @click="command('conversation.context', selectedText)">引用选中文本到会话</el-button>
            </div>
          </Teleport>
        </section>
        <el-empty v-else description="选择一条事项查看详情" :image-size="50" />
      </div>
    </div>
    <PluginJiraDialog v-if="selected && jiraOpen" v-model="jiraOpen" :plugin-id="id" :record="selected" :mode="jiraMode" @updated="updated" />
  </div>
</template>

<style scoped>
.plugin-workspace { padding: 0 4px 20px; overflow: auto; min-height: 0; }
.toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0; }
.toolbar > .el-input { max-width: 400px; }
.toolbar > .el-select { width: 220px; max-width: 100%; }
.record-browser {
  container: record-browser / inline-size;
  margin-top: 12px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: var(--ui-surface);
}
.record-browser-intro { padding: 16px 16px 0; }
.record-browser-intro h2, .record-browser-intro p { margin: 0 0 6px; }
.plugin-record-filters {
  gap: 8px;
  margin: 0;
  padding: 12px;
  border-bottom: 1px solid var(--ui-border);
}
.plugin-record-filters > .el-input { flex: 1 1 220px; min-width: 0; }
.plugin-record-filters > .el-select { width: 152px; }
.plugin-record-filters > :last-child { margin-left: auto; }
.records-layout { display: grid; grid-template-columns: clamp(240px, 27%, 320px) minmax(0, 1fr); min-height: 380px; }
.record-list {
  min-width: 0;
  max-height: 66dvh;
  align-self: start;
  overflow: auto;
  padding: 8px;
}
.record-row {
  border: 1px solid transparent;
  border-radius: 7px;
  padding: 10px 12px;
  text-align: left;
  color: var(--ui-text);
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease;
}
.record-row + .record-row { margin-top: 2px; }
.record-row:hover { background: var(--ui-raised); }
.record-row.active { background: var(--ui-accent-soft); border-color: color-mix(in srgb, var(--ui-accent) 22%, var(--ui-border)); }
.record-row:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -2px; }
.record-row-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.record-row-head strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.record-status-pill { font-size: 11.5px; padding: 1px 8px; border-radius: 999px; background: var(--ui-raised); color: var(--ui-secondary); flex-shrink: 0; }
.record-excerpt { color: var(--ui-muted); overflow-wrap: anywhere; margin: 4px 0; font-size: 12px; line-height: 1.45; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.record-row small { color: var(--ui-muted); font-size: 11.5px; }
.record-badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0; overflow-wrap: anywhere; }
.record-tag { padding: 1px 7px; border-radius: 6px; background: var(--ui-accent-soft); color: var(--ui-accent); font-size: 11px; }
.record-check-pill { padding: 1px 7px; border-radius: 6px; background: var(--ui-raised); color: var(--ui-text); font-size: 11px; }
.record-url-link { display: inline-flex; align-items: center; gap: 3px; font-size: 11.5px; color: var(--ui-accent); }
.record-editor { min-width: 0; border-inline-start: 1px solid var(--ui-border); }
.record-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; padding: 9px 14px; border-bottom: 1px solid var(--ui-border); }
.record-toolbar > .record-actions { margin-inline-start: auto; }
.record-view-switch {
  --el-segmented-color: var(--ui-secondary);
  --el-segmented-bg-color: var(--ui-raised);
  --el-segmented-item-selected-color: var(--ui-accent);
  --el-segmented-item-selected-bg-color: var(--ui-surface);
  --el-segmented-item-hover-color: var(--ui-text);
  --el-segmented-item-hover-bg-color: var(--ui-hover);
  --el-segmented-item-active-bg-color: var(--ui-accent-soft);
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  font-size: 12px;
}
.record-view-switch :deep(.el-segmented__item-selected) { border-radius: 4px; box-shadow: 0 0 0 1px var(--ui-border); }
.record-view-switch :deep(.el-segmented__item-selected.is-focus-visible::before) { outline-color: var(--ui-accent); outline-offset: 0; }
.record-view-label { display: inline-flex; align-items: center; gap: 4px; }
.record-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.record-actions > .el-button + .el-button { margin-left: 0; }
.record-article, .record-associations { max-width: 92ch; margin-inline: auto; padding-inline: clamp(16px, 3.8cqi, 42px); }
.record-article { padding-block: 24px; overflow-wrap: anywhere; user-select: text; }
.record-title { margin: 0 0 16px; font-size: clamp(20px, 2.4cqi, 27px); line-height: 1.35; }
.record-article :deep(.agent-markdown) { font-size: 14px; line-height: 1.7; }
.record-inline-input { display: block; font: inherit; color: inherit; }
.record-body-input { font: 14px/1.7 var(--sans); letter-spacing: -.004em; }
.record-inline-input :deep(.el-textarea__inner), .record-inline-input :deep(.el-input__wrapper) {
  display: block;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  box-shadow: none;
}
.record-inline-input :deep(.el-textarea__inner), .record-inline-input :deep(.el-input__inner) {
  font: inherit;
  letter-spacing: inherit;
  color: inherit;
  overflow-wrap: anywhere;
  resize: none;
}
.record-inline-input :deep(.el-textarea__inner:focus), .record-inline-input :deep(.el-input__wrapper:focus-within) {
  outline: 1px solid color-mix(in srgb, var(--ui-accent) 42%, transparent);
  outline-offset: 4px;
}
.record-source { margin: 0; padding: 12px; border: 1px solid var(--ui-border); border-radius: 6px; background: var(--ui-raised); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.6; }
.record-fields { display: grid; grid-template-columns: fit-content(35%) minmax(0, 1fr); gap: 6px 14px; margin: 16px 0 0; padding-top: 12px; border-top: 1px solid var(--ui-border); font-size: 13px; }
.record-fields dt, .record-muted, .record-associations p { color: var(--ui-muted); }
.record-fields dd { margin: 0; }
.record-metadata { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--ui-border); }
.record-selection-action { position: fixed; z-index: 70; transform: translateX(-50%); }
.record-selection-action.record-selection-above { transform: translate(-50%, -100%); }
.record-selection-action > button { box-shadow: 0 2px 8px rgb(0 0 0 / 16%); }
.record-associations { border-top: 1px solid var(--ui-border); padding-block: 14px; font-size: 13px; }
.record-associations h3 { margin: 0 0 8px; font-size: 13px; }
.record-associations h3:not(:first-child) { margin-top: 12px; }
.record-associations p { margin: 6px 0; overflow-wrap: anywhere; }
.record-editor .el-select, .record-editor :deep(.el-date-editor) { width: 100%; }
.tags-editor { width: 100%; display: grid; gap: 8px; }
.tags-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.url-editor { width: 100%; display: flex; align-items: center; gap: 10px; }
.url-editor a { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; font-size: 12.5px; color: var(--ui-accent); }
.unknown-operation-box { margin: 8px 0; padding: 10px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--el-color-warning, #e6a23c) 45%, var(--ui-border)); background: color-mix(in srgb, var(--el-color-warning, #e6a23c) 8%, var(--ui-surface)); }
.unknown-operation-box small { color: var(--ui-muted); font-size: 11.5px; }
a { color: var(--ui-accent); }
@container record-browser (max-width: 620px) {
  .records-layout { grid-template-columns: minmax(0, 1fr); }
  .record-list { max-height: 14rem; }
  .record-editor { border-inline-start: 0; border-top: 1px solid var(--ui-border); }
  .record-toolbar > .record-actions { margin-inline-start: 0; }
}
</style>
