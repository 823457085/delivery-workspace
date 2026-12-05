<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { Download, Eye, FileText, SquareArrowOutUpRight } from '@lucide/vue';
import { ElMessage } from 'element-plus';
import { isAgentImageAttachment, type AgentAttachment } from '../../../shared/agent-runtime';
import { agentFilePreviewKind } from '../../../shared/agent-file-preview';

const AgentArtifactPreview = defineAsyncComponent(() => import('./AgentArtifactPreview.vue'));
const props = defineProps<{ attachment?: AgentAttachment; id: string }>();
const url = computed(() => `/api/agent-runtimes/attachments/${encodeURIComponent(props.id)}`);
const name = computed(() => props.attachment?.name || '附件');
const previewable = computed(() => agentFilePreviewKind(name.value));
const image = computed(() => !!props.attachment && isAgentImageAttachment(props.attachment));
const previewOpen = ref(false);
const opening = ref(false);

async function open() {
  opening.value = true;
  try {
    const response = await fetch(`${url.value}/open`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Delivery-Confirmed': 'yes' }, body: '{}' });
    if (!response.ok) {
      const result = await response.json().catch(() => undefined) as { message?: string } | undefined;
      throw new Error(result?.message || '打开附件失败');
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '打开附件失败');
  } finally {
    opening.value = false;
  }
}
</script>

<template>
  <a v-if="image" class="attachment-image" :href="url" target="_blank" rel="noopener">
    <img :src="url" :alt="name" loading="lazy" decoding="async" /><span>{{ name }}</span>
  </a>
  <div v-else class="attachment-file">
    <FileText :size="16" class="attachment-icon" aria-hidden="true" />
    <span class="attachment-name" :title="name">{{ name }}</span>
    <div class="attachment-actions">
      <button v-if="previewable" type="button" title="在工作台内预览" :aria-label="`预览 ${name}`" @click="previewOpen = true"><Eye :size="14" /></button>
      <button v-if="previewable" type="button" title="在工作台主机用默认应用打开" :aria-label="`打开附件 ${name}`" :disabled="opening" @click="open"><SquareArrowOutUpRight :size="14" /></button>
      <a :href="url" download title="下载附件" :aria-label="`下载 ${name}`"><Download :size="14" /></a>
    </div>
    <AgentArtifactPreview v-if="previewOpen" :name="name" :endpoint="`${url}/preview`" :download="url" @closed="previewOpen = false" />
  </div>
</template>

<style scoped>
.attachment-image{display:grid;gap:4px;width:96px;color:var(--ui-muted);text-decoration:none;font-size:12px;line-height:16px}
.attachment-image img{display:block;width:96px;height:72px;border:1px solid var(--ui-border);border-radius:var(--ds-radius-xs,8px);object-fit:cover}
.attachment-image span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.attachment-file{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;max-width:100%;min-height:36px;padding:5px 8px;border:1px solid var(--ui-border);border-radius:var(--ds-radius-xs,8px);background:var(--ui-surface);font-size:12px}
.attachment-icon{color:var(--ui-accent);flex:none}
.attachment-name{min-width:0;max-width:280px;overflow-wrap:anywhere}
.attachment-actions{display:flex;gap:2px;margin-left:auto}
.attachment-actions :is(button,a){display:grid;place-items:center;width:24px;height:24px;padding:0;border:1px solid transparent;border-radius:5px;background:transparent;color:var(--ui-text);cursor:pointer}
.attachment-actions :is(button,a):hover{border-color:var(--ui-border);background:var(--ui-raised);color:var(--ui-accent)}
.attachment-actions button:disabled{opacity:.55;cursor:wait}
</style>
