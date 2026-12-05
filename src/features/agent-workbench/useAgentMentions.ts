/**
 * 设计说明：@ 选择上下文，$ 单独选择 Codex Skills。
 * 模式改变真实运行参数；其他选项只写入可识别引用，不在浏览器读取文件正文或执行业务写操作。
 */
import { computed, shallowRef, watch, type Ref } from 'vue';
import type { AgentProvider, AgentRunMode, AgentSkillOption } from '../../../shared/agent-runtime';
import type { AgentBusinessMention } from './agent-business-context';
import type { AgentNote } from '../../../shared/agent-notes';
import { noteRequest } from './useAgentNotes';
import { integrationCatalog } from '../../../shared/integration-plugins';
import { useIntegrationPlugins } from '../../plugins/runtime';

export type AgentMentionKind = string;
const mentionTrigger = /(^|\s)([@$])([^\s@"]*)$/;

export interface AgentMentionOption {
  id: string;
  kind: AgentMentionKind;
  label: string;
  detail: string;
  value: string;
}

interface AgentMentionContext {
  workspacePath: string;
  provider: AgentProvider;
  modes: AgentRunMode[];
  selectedMode?: AgentRunMode;
  modeLocked?: boolean;
  businessOptions?: AgentBusinessMention[];
}

const modeDetails: Record<AgentRunMode, { label: string; detail: string }> = {
  agent: { label: 'Agent 模式', detail: '可修改工作区并运行必要命令' },
  plan: { label: 'Plan 模式', detail: '只读分析并输出可执行方案' },
  ask: { label: 'Ask 模式', detail: '只读回答当前问题' },
};

export interface AgentFolderMentionItem {
  path: string;
  fileCount: number;
}

export interface AgentSymbolMentionItem {
  name: string;
  kind: string;
  path: string;
  line: number;
  exported?: boolean;
  signature?: string;
}

export function shouldPrioritizeSkillMentions(query: string | undefined) {
  const term = query?.trim() || '';
  if (!term) return false;
  if (/^(?:jira(?:任务)?|项目|接口|合入|文档|confluence|folder|dir|目录|symbol|sym|fn|符号|函数)(?:[:：\s]|$)/i.test(term)) return false;
  return !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+$/i.test(term);
}

type SearchableSkill = AgentSkillOption & { searchDescription?: string };

function skillItems(value: unknown): SearchableSkill[] {
  return Array.isArray(value) ? value.filter((item): item is SearchableSkill => !!item
    && typeof item.invocation === 'string' && typeof item.name === 'string') : [];
}

export function useAgentMentions(draft: Ref<string>, context: () => AgentMentionContext, disabled: () => boolean,
  onSelectMode: (mode: AgentRunMode) => void, providers = useIntegrationPlugins().mentions) {
  const files = shallowRef<string[]>([]);
  const folders = shallowRef<AgentFolderMentionItem[]>([]);
  const symbols = shallowRef<AgentSymbolMentionItem[]>([]);
  const skills = shallowRef<SearchableSkill[]>([]);
  const catalog = shallowRef<{ workspace: string; skills: SearchableSkill[]; fetchedAt: number; pending: boolean }>();
  const skillLoading = shallowRef(false);
  const notes = shallowRef<AgentNote[]>([]);
  const documents = shallowRef<AgentMentionOption[]>([]);
  const documentProvider = (term: string) => providers.value.find(provider => provider.prefixes.some(prefix => term.toLowerCase().startsWith(prefix.toLowerCase() + ':') || term.toLowerCase().startsWith(prefix.toLowerCase() + '：')));
  const documentError = shallowRef('');
  const loading = shallowRef(false);
  const open = shallowRef(false);
  const activeIndex = shallowRef(0);
  const triggerMatch = computed(() => draft.value.match(mentionTrigger));
  const mentionQuery = computed(() => triggerMatch.value?.[3]);
  const skillOnly = computed(() => triggerMatch.value?.[2] === '$');
  const prioritizeSkills = computed(() => skillOnly.value || shouldPrioritizeSkillMentions(mentionQuery.value));
  const options = computed<AgentMentionOption[]>(() => {
    const state = context();
    const rawTerm = mentionQuery.value || '';
    const term = rawTerm.toLowerCase();
    const currentCatalog = catalog.value?.workspace === state.workspacePath ? catalog.value.skills : [];
    const skillRows = skillOnly.value ? currentCatalog.filter(skill => !term
      || [skill.invocation, skill.name, skill.description, skill.searchDescription, skill.sourceLabel].join(' ').toLowerCase().includes(term)) : skills.value;
    const skillOptions = skillRows.map((skill) => ({ id: `skill:${skill.invocation}`, kind: 'skill' as const, label: `$${skill.invocation}`,
      detail: skill.description || skill.sourceLabel, value: skill.invocation }));
    if (skillOnly.value) return skillOptions;
    if (documentProvider(term)) return documents.value;
    const explicitFolder = /^(?:folder|dir|目录)[:：]/i.test(rawTerm);
    const explicitSymbol = /^(?:symbol|sym|fn|符号|函数)[:：]/i.test(rawTerm);
    const folderOptions = folders.value.map(folder => ({
      id: `folder:${folder.path}`,
      kind: 'folder' as const,
      label: folder.path,
      detail: `工作区目录模块 · ${folder.fileCount} 个文件`,
      value: folder.path,
    }));
    const symbolOptions = symbols.value.map(sym => ({
      id: `symbol:${sym.path}:${sym.line}:${sym.name}`,
      kind: 'symbol' as const,
      label: `${sym.name} (${sym.kind})`,
      detail: `${sym.path}:${sym.line}${sym.signature ? ` · ${sym.signature}` : ''}`,
      value: `${sym.path}:${sym.line}`,
    }));
    if (explicitFolder) return folderOptions;
    if (explicitSymbol) return symbolOptions;
    const availableModes = state.modeLocked && state.selectedMode ? [state.selectedMode] : state.modes;
    const modes = availableModes.filter((mode) => {
      const item = modeDetails[mode];
      return !term || `${mode} ${item.label} ${item.detail}`.toLowerCase().includes(term);
    }).map((mode) => ({ id: `mode:${mode}`, kind: 'mode' as const, label: modeDetails[mode].label,
      detail: state.modeLocked ? '当前会话模式，续聊时保持不变' : modeDetails[mode].detail, value: mode }));
    const filteredBusiness = (state.businessOptions || []).filter(option => !term
      || `${option.label} ${option.detail} ${option.value}`.toLowerCase().includes(term));
    const visibleBusiness = term ? filteredBusiness.slice(0, 40) : (['jira', 'project', 'interface', 'merge'] as const)
      .flatMap(type => filteredBusiness.filter(option => option.type === type).slice(0, 8));
    const business = visibleBusiness
      .map(option => ({ id: option.id, kind: 'business' as const, label: option.label, detail: option.detail, value: option.value }));
    const fileOptions = files.value.map((file) => ({ id: `file:${file}`, kind: 'file' as const, label: file, detail: '工作区文件', value: file }));
    const noteOptions = notes.value.map(note => ({ id: note.reference, kind: 'note' as const, label: note.title, detail: note.path, value: note.reference }));
    return prioritizeSkills.value
      ? [...skillOptions, ...noteOptions, ...modes, ...symbolOptions, ...folderOptions, ...fileOptions]
      : [...business, ...modes, ...skillOptions, ...noteOptions, ...folderOptions, ...symbolOptions, ...fileOptions];
  });
  const activeOption = computed(() => options.value[activeIndex.value]);

  watch([mentionQuery, skillOnly, () => context().workspacePath, () => context().provider, disabled, providers], ([query, skillsOnly, workspace, provider, isDisabled], _previous, onCleanup) => {
    documentError.value = '';
    documents.value = [];
    if (query === undefined || isDisabled || (skillsOnly && provider !== 'codex')) { open.value = false; files.value = []; folders.value = []; symbols.value = []; skills.value = []; notes.value = []; loading.value = false; return; }
    open.value = true;
    activeIndex.value = 0;
    files.value = []; folders.value = []; symbols.value = []; skills.value = []; notes.value = [];
    if (skillsOnly) { loading.value = false; return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      loading.value = true;
      try {
        const source = documentProvider(query);
        if (!source && integrationCatalog.some(plugin => plugin.mention?.prefixes.some(prefix => query.startsWith(prefix + ':') || query.startsWith(prefix + '：')))) { documentError.value = '文档提供者未接入或尚未配置，请在插件管理中检查'; return; }
        if (source) {
          try {
            const data = await source.search(workspace, query.replace(/^[^:：]*[:：]/, ''), controller.signal);
            if (!controller.signal.aborted) documents.value = data;
          } catch (error) { if (!controller.signal.aborted) documentError.value = error instanceof Error ? error.message : String(error); }
          return;
        }
        const params = new URLSearchParams({ workspacePath: workspace, provider, q: query });
        const [workspaceResult, noteResult] = await Promise.allSettled([
          workspace ? fetch(`/api/agent-runtimes/mentions?${params}`, { signal: controller.signal }).then(async response => {
            const data = await response.json() as { message?: string; files?: unknown; skills?: unknown; folders?: unknown; symbols?: unknown };
            if (!response.ok) throw new Error(data.message || '候选项读取失败');
            return data;
          }) : Promise.resolve({ files: [], skills: [], folders: [], symbols: [] }),
          noteRequest<{ notes: AgentNote[] }>(`notes?q=${encodeURIComponent(query)}`, undefined, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        const data = workspaceResult.status === 'fulfilled' ? workspaceResult.value : { files: [], skills: [], folders: [], symbols: [] };
        notes.value = noteResult.status === 'fulfilled' ? noteResult.value.notes : [];
        files.value = Array.isArray(data.files) ? data.files.filter((item: unknown): item is string => typeof item === 'string') : [];
        folders.value = Array.isArray(data.folders) ? data.folders.filter((item: unknown): item is AgentFolderMentionItem => !!item && typeof item === 'object'
          && typeof (item as AgentFolderMentionItem).path === 'string' && typeof (item as AgentFolderMentionItem).fileCount === 'number') : [];
        symbols.value = Array.isArray(data.symbols) ? data.symbols.filter((item: unknown): item is AgentSymbolMentionItem => !!item && typeof item === 'object'
          && typeof (item as AgentSymbolMentionItem).name === 'string' && typeof (item as AgentSymbolMentionItem).path === 'string'
          && typeof (item as AgentSymbolMentionItem).line === 'number') : [];
        skills.value = skillItems(data.skills);
        activeIndex.value = 0;
      } catch {
        if (!controller.signal.aborted) { files.value = []; folders.value = []; symbols.value = []; skills.value = []; notes.value = []; }
      } finally { if (!controller.signal.aborted) loading.value = false; }
    }, 120);
    onCleanup(() => { clearTimeout(timer); controller.abort(); });
  }, { immediate: true });

  // A Skill popup loads one catalog per workspace. Typing only filters the in-memory list.
  watch(() => open.value && skillOnly.value && !disabled() && context().provider === 'codex'
    ? context().workspacePath : undefined, (workspace, _previous, onCleanup) => {
    const cached = catalog.value;
    if (workspace === undefined || cached?.workspace === workspace && !cached.pending && Date.now() - cached.fetchedAt < 10_000) {
      skillLoading.value = false;
      return;
    }

    const controller = new AbortController();
    const catalogWorkspace = workspace;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshDelay = 250;
    const params = new URLSearchParams({ scope: 'skills', workspacePath: workspace, provider: 'codex' });
    const deadline = Date.now() + 12_000;
    skillLoading.value = true;
    async function refresh() {
      try {
        const response = await fetch(`/api/agent-runtimes/mentions?${params}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6500)]),
        });
        if (!response.ok) throw new Error('Skill 候选读取失败');
        const data = await response.json() as { skills?: unknown; pluginDiscoveryPending?: boolean };
        if (controller.signal.aborted) return;
        const selected = activeOption.value?.id;
        const pending = data.pluginDiscoveryPending === true;
        catalog.value = { workspace: catalogWorkspace, skills: skillItems(data.skills), fetchedAt: Date.now(), pending };
        const index = options.value.findIndex(option => option.id === selected);
        activeIndex.value = index < 0 ? 0 : index;
        if (pending && Date.now() < deadline) {
          timer = setTimeout(() => void refresh(), refreshDelay);
          refreshDelay = Math.min(refreshDelay * 2, 1250);
          return;
        }
      } catch {
        // Keep the last usable catalog when a refresh fails.
      }
      if (!controller.signal.aborted) skillLoading.value = false;
    }
    onCleanup(() => { clearTimeout(timer); controller.abort(); });
    void refresh();
  });

  function replaceTrigger(replacement = '') {
    draft.value = draft.value.replace(mentionTrigger, (_match, prefix: string) => `${prefix}${replacement}`);
  }

  function select(option: AgentMentionOption) {
    if (option.kind === 'mode') {
      if (!context().modeLocked) onSelectMode(option.value as AgentRunMode);
      replaceTrigger();
    } else if (option.kind === 'skill') {
      replaceTrigger(`$${option.value} `);
    } else if (option.kind === 'business') {
      replaceTrigger(`${option.value} `);
    } else {
      const reference = /\s/.test(option.value) ? `@"${option.value}"` : `@${option.value}`;
      replaceTrigger(`${reference} `);
    }
    open.value = false;
  }

  function insertTrigger(trigger: '@' | '$' = '@') {
    draft.value = `${draft.value}${draft.value && !/\s$/.test(draft.value) ? ' ' : ''}${trigger}`;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return false;
    if (!open.value) return false;
    if (event.key === 'Escape') {
      open.value = false;
      event.preventDefault();
      return true;
    }
    if (!options.value.length) return false;
    if (event.key === 'ArrowDown') activeIndex.value = (activeIndex.value + 1) % options.value.length;
    else if (event.key === 'ArrowUp') activeIndex.value = (activeIndex.value - 1 + options.value.length) % options.value.length;
    else if (event.key === 'Enter' || event.key === 'Tab') select(options.value[activeIndex.value]);
    else return false;
    event.preventDefault();
    return true;
  }

  return { labels: computed(() => Object.fromEntries(providers.value.map(item => [item.kind, item.label]))), loading: computed(() => skillOnly.value ? skillLoading.value && !options.value.length : loading.value), open, options, activeOption, prioritizeSkills, skillOnly, documentError, select, insertTrigger, handleKeydown };
}
