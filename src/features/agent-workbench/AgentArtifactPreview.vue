<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { AgentFilePreview } from '../../../shared/agent-file-preview';

const AgentMarkdown = defineAsyncComponent(() => import('./AgentMarkdown.vue'));
const props = defineProps<{ name: string; endpoint: string; download: string }>();
const emit = defineEmits<{ closed: [] }>();
const visible = ref(true);
const loading = ref(false);
const error = ref('');
const data = shallowRef<AgentFilePreview>();
let request: AbortController | undefined;

async function load(sheet = 0) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  loading.value = true;
  error.value = '';
  try {
    const url = new URL(props.endpoint, window.location.origin);
    url.searchParams.set('sheet', String(sheet));
    const response = await fetch(url, { signal: controller.signal });
    const result = await response.json().catch(() => undefined) as AgentFilePreview | { message?: string } | undefined;
    if (!response.ok || !result || !('kind' in result)) {
      throw new Error(result && 'message' in result && result.message || '无法读取文件预览');
    }
    if (!controller.signal.aborted) data.value = result;
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : '无法读取文件预览';
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

onMounted(() => void load());
onBeforeUnmount(() => request?.abort());
</script>

<template>
  <el-dialog v-model="visible" :title="name" width="min(960px, 95vw)" append-to-body @closed="emit('closed')">
    <div v-if="data?.kind === 'workbook'" class="artifact-sheets">
      <label>工作表
        <select :value="data.sheetIndex" :disabled="loading" @change="load(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(sheet, index) in data.sheets" :key="index" :value="index">{{ sheet }}</option>
        </select>
      </label>
    </div>
    <p v-if="loading" role="status">正在读取预览…</p>
    <el-alert v-else-if="error" :title="error" type="error" :closable="false" show-icon />
    <template v-else-if="data">
      <p v-if="data.truncated" class="artifact-preview-notice">
        {{ data.kind === 'workbook' ? '仅显示前 40 行、20 列及部分长文本。' : '文件较大，仅显示前 512 KiB。' }}下载可查看完整内容。
      </p>
      <div v-if="data.kind === 'markdown'" class="artifact-preview-scroll">
        <AgentMarkdown :source="data.content" :render-business-cards="false" />
      </div>
      <div v-else-if="data.rows.length" class="artifact-preview-scroll">
        <table>
          <thead><tr><th scope="col">行号</th><th v-for="column in data.columns" :key="column" scope="col">{{ column }}</th></tr></thead>
          <tbody>
            <tr v-for="row in data.rows" :key="row.number">
              <th scope="row">{{ row.number }}</th>
              <td v-for="(cell, index) in row.cells" :key="index">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>该工作表没有可预览的内容。</p>
    </template>
    <template #footer><a :href="download" download class="el-button">下载文件</a></template>
  </el-dialog>
</template>

<style scoped>
.artifact-sheets{margin-bottom:10px}.artifact-sheets label{display:flex;align-items:center;gap:8px}
.artifact-sheets select{max-width:75%;padding:5px 8px;border:1px solid var(--ui-border);border-radius:6px;background:var(--ui-surface);color:var(--ui-text)}
.artifact-preview-scroll{max-height:58vh;overflow:auto;overscroll-behavior:contain}
.artifact-preview-notice{color:var(--ui-muted);margin:0 0 8px}
table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:12px}
th,td{border-right:1px solid var(--ui-border);border-bottom:1px solid var(--ui-border);padding:5px 8px;text-align:left;white-space:pre-wrap;max-width:260px;overflow-wrap:anywhere}
th{background:var(--ui-raised);color:var(--ui-secondary)}thead th{position:sticky;top:0}
td{color:var(--ui-text)}
</style>
