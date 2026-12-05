<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { Copy, Download, Eye, FileSpreadsheet, FileText, FolderOpen, SquareArrowOutUpRight } from '@lucide/vue';
import { ElMessage } from 'element-plus';
import { codexCitationBasename, type CodexFileCitation } from '../../../shared/codex-file-citation';
import type { AgentRun } from '../../../shared/agent-runtime';
import { agentFilePreviewKind } from '../../../shared/agent-file-preview';
import { citedRunFile, requestRunFileAction } from './file-citation';

const AgentArtifactPreview = defineAsyncComponent(() => import('./AgentArtifactPreview.vue'));
const props = defineProps<{ citation: CodexFileCitation; run?: Pick<AgentRun, 'id' | 'workspacePath' | 'changedFiles'> }>();
const name = computed(() => codexCitationBasename(props.citation.path));
const workbook = computed(() => props.citation.kind === 'workbook' || /\.(xlsx?|ods|csv)$/i.test(name.value));
const file = computed(() => citedRunFile(props.citation.path, props.run));
function fileUrl(action: 'artifact-preview' | 'download-file') {
  if (file.value) return `/api/agent-runtimes/runs/${file.value.runId}/${action}?path=${encodeURIComponent(file.value.path)}`;
}
const download = computed(() => fileUrl('download-file'));
const previewEndpoint = computed(() => agentFilePreviewKind(name.value) ? fileUrl('artifact-preview') : undefined);
const previewOpen = ref(false);
const opening = ref(false);

async function openFile(action: 'open-default-file' | 'reveal-file') {
  if (!file.value || opening.value) return;
  opening.value = true;
  try {
    await requestRunFileAction(file.value, action);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '打开文件失败');
  } finally {
    opening.value = false;
  }
}

async function copyPath() {
  try {
    await navigator.clipboard.writeText(props.citation.path);
    ElMessage.success('已复制文件路径');
  } catch {
    ElMessage.error('复制失败，请检查剪贴板权限');
  }
}
</script>

<template>
  <div class="file-citation">
    <component :is="workbook ? FileSpreadsheet : FileText" class="citation-icon" :size="17" aria-hidden="true" />
    <div class="citation-file">
      <span class="citation-name" :title="citation.path">{{ name }}</span>
      <small>{{ workbook ? '电子表格' : '文件' }}<template v-if="!download"> · 工作台无法读取该路径</template></small>
    </div>
    <div class="citation-actions">
      <template v-if="file">
        <button v-if="previewEndpoint" type="button" title="在工作台内预览" :aria-label="`预览 ${name}`" @click="previewOpen = true">
          <Eye :size="14" aria-hidden="true" /> 预览
        </button>
        <button type="button" title="在工作台主机用默认应用打开文件" :aria-label="`打开文件 ${name}`" :disabled="opening" @click="openFile('open-default-file')">
          <SquareArrowOutUpRight :size="14" aria-hidden="true" /> 打开
        </button>
        <button type="button" title="打开文件所在路径" :aria-label="`打开 ${name} 所在路径`" :disabled="opening" @click="openFile('reveal-file')">
          <FolderOpen :size="14" aria-hidden="true" />
        </button>
      </template>
      <a v-if="download" :href="download" download :aria-label="`下载 ${name}`"><Download :size="13" /> 下载</a>
      <button type="button" :aria-label="`复制 ${name} 的路径`" @click="copyPath"><Copy :size="13" /> 复制路径</button>
    </div>
    <AgentArtifactPreview v-if="previewOpen && previewEndpoint && download" :name="name" :endpoint="previewEndpoint"
      :download="download" @closed="previewOpen = false" />
  </div>
</template>

<style scoped>
.file-citation{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;margin-block:6px;border:1px solid var(--ui-border);border-radius:8px;background:var(--ui-raised);min-width:0}
.citation-icon{color:var(--ui-accent);flex:none}
.citation-file{display:grid;gap:1px;flex:1 1 150px;min-width:0}
.citation-name{font-weight:600;overflow-wrap:anywhere}
.citation-file small{color:var(--ui-muted)}
.citation-actions{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.citation-actions a,.citation-actions button{display:inline-flex;align-items:center;gap:4px;padding:3px 6px;border:1px solid var(--ui-border);border-radius:5px;background:var(--ui-surface);color:var(--ui-text);font:inherit;font-size:12px;text-decoration:none;cursor:pointer;white-space:nowrap}
.citation-actions a:hover,.citation-actions button:hover{color:var(--ui-accent);border-color:var(--ui-accent)}
.citation-actions button:disabled{opacity:.55;cursor:wait}
</style>
