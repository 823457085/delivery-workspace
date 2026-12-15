import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  readHostModelCatalogSnapshot,
  recordHostModelCatalogSnapshot
} from '@/runtime/native-chat/model-catalogs/host-model-catalog-snapshots'
import { readModelMenuCatalog } from '@/runtime/native-chat/model-catalogs/model-menu-catalog-read'
import { getAgentSessionOptionLaunchCatalog } from '../../../../shared/agent-session/options/agent-session-option-catalog'
import { classifyAgentModels } from '../../../../shared/agent-session/options/model-catalog/legacy-agent-models'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'

export type QuickModelPick = {
  model: string
  effort: string
}

export type QuickAgentModelOption = {
  id: string
  label: string
  description?: string
  isDefault: boolean
  isLegacy: boolean
  efforts: readonly { value: string; label: string }[]
  defaultEffort?: string
}

export type QuickAgentCatalogState = {
  models: readonly QuickAgentModelOption[]
  loading: boolean
  isLive: boolean
  refresh: () => void
}

const LOCAL_TARGET = { kind: 'local' as const }
const AGENT_PREF_STORAGE_KEY = 'orca-delivery:preferred-quick-agent:v1'
const MODEL_PREF_STORAGE_KEY = 'orca-delivery:preferred-quick-models:v1'
const PICKABLE_AGENTS: readonly Exclude<TuiAgent, 'blank'>[] = [
  'claude',
  'codex',
  'antigravity',
  'cursor'
]

export function loadPreferredQuickAgent(): Exclude<TuiAgent, 'blank'> {
  try {
    const saved = localStorage.getItem(AGENT_PREF_STORAGE_KEY)
    if (saved && (PICKABLE_AGENTS as readonly string[]).includes(saved)) {
      return saved as Exclude<TuiAgent, 'blank'>
    }
  } catch {
    // ignore storage errors
  }
  return 'claude'
}

export function savePreferredQuickAgent(agent: Exclude<TuiAgent, 'blank'>): void {
  try {
    localStorage.setItem(AGENT_PREF_STORAGE_KEY, agent)
  } catch {
    // ignore storage errors
  }
}

export function loadInitialRaceModels(): Partial<Record<Exclude<TuiAgent, 'blank'>, string>> {
  const result: Partial<Record<Exclude<TuiAgent, 'blank'>, string>> = {}
  for (const agent of PICKABLE_AGENTS) {
    result[agent] = loadPreferredQuickModel(agent).model
  }
  return result
}

const EFFORT_LABELS: Readonly<Record<string, string>> = {
  none: '无',
  off: '关闭',
  minimal: '极简',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高',
  ultra: '极高',
  persistent: '持久',
  ultracode: 'Ultracode'
}

export function formatQuickEffortLabel(value: string, fallback?: string): string {
  return EFFORT_LABELS[value] ?? fallback ?? value
}

function readStoredQuickModels(): Record<string, QuickModelPick> {
  try {
    const raw = localStorage.getItem(MODEL_PREF_STORAGE_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const next: Record<string, QuickModelPick> = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object') {
        const rec = val as Record<string, unknown>
        next[key] = {
          model: typeof rec.model === 'string' ? rec.model : '',
          effort: typeof rec.effort === 'string' ? rec.effort : ''
        }
      }
    }
    return next
  } catch {
    return {}
  }
}

export function loadPreferredQuickModel(agent: TuiAgent): QuickModelPick {
  return readStoredQuickModels()[agent] ?? { model: '', effort: '' }
}

export function savePreferredQuickModel(agent: TuiAgent, pick: QuickModelPick): void {
  try {
    const all = readStoredQuickModels()
    all[agent] = pick
    localStorage.setItem(MODEL_PREF_STORAGE_KEY, JSON.stringify(all))
  } catch {
    // ignore storage errors
  }
}

function fallbackSeedModels(agent: TuiAgent): QuickAgentModelOption[] {
  const seed = getAgentSessionOptionLaunchCatalog(agent)?.models ?? []
  return seed.map((item) => {
    const effortOpt = item.options.find((opt) => opt.id === 'effort' && opt.kind.type === 'select')
    const efforts =
      effortOpt && effortOpt.kind.type === 'select'
        ? effortOpt.kind.choices.map((c) => ({
            value: c.value,
            label: formatQuickEffortLabel(c.value, c.label)
          }))
        : []
    const defaultEffort =
      effortOpt && effortOpt.kind.type === 'select' ? effortOpt.kind.defaultValue : undefined
    return {
      id: item.id,
      label: item.label,
      description: item.description,
      isDefault: item.isDefault === true,
      isLegacy: false,
      efforts,
      defaultEffort
    }
  })
}

function toQuickModelOptions(
  agent: TuiAgent,
  rows: readonly AgentSessionModelOption[]
): QuickAgentModelOption[] {
  const { legacy, hidden } = classifyAgentModels(agent, rows)
  const visible = rows
    .filter((row) => !hidden.has(row.id))
    .map((row): QuickAgentModelOption => {
      const rawEfforts = row.levelVariants ? [] : (row.chatEfforts ?? row.efforts)
      return {
        id: row.id,
        label: row.label,
        description: row.description,
        isDefault: row.isDefault === true,
        isLegacy: legacy.has(row.id),
        efforts: rawEfforts.map((choice) => ({
          value: choice.value,
          label: formatQuickEffortLabel(choice.value, choice.label)
        })),
        defaultEffort: row.levelVariants ? undefined : row.defaultEffort
      }
    })
  const primary = visible.filter((item) => !item.isLegacy)
  const older = visible.filter((item) => item.isLegacy)
  return [...primary, ...older]
}

async function fetchLiveCatalogForAgent(
  agent: TuiAgent,
  relist: boolean,
  signal: AbortSignal
): Promise<AgentSessionModelCatalogResult | undefined> {
  try {
    const first = await readModelMenuCatalog({ target: LOCAL_TARGET, agent, relist }, false, signal)
    if (signal.aborted) {
      return undefined
    }
    if (
      first &&
      first.origin !== 'unknown' &&
      first.models.length > 0 &&
      !first.listingInProgress
    ) {
      recordHostModelCatalogSnapshot(LOCAL_TARGET, agent, null, first)
      return first
    }
    const waited = await readModelMenuCatalog({ target: LOCAL_TARGET, agent, relist }, true, signal)
    if (signal.aborted) {
      return undefined
    }
    if (waited && waited.origin !== 'unknown' && waited.models.length > 0) {
      recordHostModelCatalogSnapshot(LOCAL_TARGET, agent, null, waited)
      return waited
    }
    return first ?? waited
  } catch {
    return undefined
  }
}

export function useQuickAgentModels(agent: TuiAgent, enabled: boolean): QuickAgentCatalogState {
  const [liveByAgent, setLiveByAgent] = useState<
    Partial<Record<TuiAgent, readonly AgentSessionModelOption[]>>
  >(() => {
    const snap = readHostModelCatalogSnapshot(LOCAL_TARGET, agent, {
      newLaunch: true,
      seedsModel: true
    })
    return snap && snap.origin !== 'unknown' && snap.models.length > 0
      ? { [agent]: snap.models }
      : {}
  })
  const [loadingAgent, setLoadingAgent] = useState<TuiAgent | null>(null)
  const [relistRequest, setRelistRequest] = useState<{ agent: TuiAgent; seq: number } | null>(null)
  const consumedRelistSeqRef = useRef(0)

  const cachedSnap = useMemo(
    () =>
      readHostModelCatalogSnapshot(LOCAL_TARGET, agent, {
        newLaunch: true,
        seedsModel: true
      }),
    [agent]
  )

  useEffect(() => {
    if (!enabled) {
      return
    }
    const forceRelist = Boolean(
      relistRequest &&
      relistRequest.agent === agent &&
      relistRequest.seq > consumedRelistSeqRef.current
    )
    if (forceRelist && relistRequest) {
      consumedRelistSeqRef.current = relistRequest.seq
    }
    if (
      !forceRelist &&
      cachedSnap &&
      cachedSnap.origin !== 'unknown' &&
      cachedSnap.models.length > 0
    ) {
      setLiveByAgent((prev) =>
        prev[agent] === cachedSnap.models ? prev : { ...prev, [agent]: cachedSnap.models }
      )
      setLoadingAgent((prev) => (prev === agent ? null : prev))
      return
    }
    const controller = new AbortController()
    setLoadingAgent(agent)
    void fetchLiveCatalogForAgent(agent, forceRelist, controller.signal).then((result) => {
      if (controller.signal.aborted) {
        return
      }
      if (result && result.origin !== 'unknown' && result.models.length > 0) {
        setLiveByAgent((prev) => ({ ...prev, [agent]: result.models }))
      }
      setLoadingAgent((prev) => (prev === agent ? null : prev))
    })
    return () => {
      controller.abort()
      setLoadingAgent((prev) => (prev === agent ? null : prev))
    }
  }, [agent, enabled, cachedSnap, relistRequest])

  const liveRows =
    liveByAgent[agent] ??
    (cachedSnap && cachedSnap.origin !== 'unknown' && cachedSnap.models.length > 0
      ? cachedSnap.models
      : undefined)

  const models = useMemo(
    () => (liveRows ? toQuickModelOptions(agent, liveRows) : fallbackSeedModels(agent)),
    [agent, liveRows]
  )

  const refresh = useCallback(() => {
    setRelistRequest((prev) => ({ agent, seq: (prev?.seq ?? 0) + 1 }))
  }, [agent])

  return {
    models,
    loading: enabled && loadingAgent === agent,
    isLive: Boolean(liveRows && liveRows.length > 0),
    refresh
  }
}

export function buildQuickSessionOptions(
  model: string,
  effort: string,
  models: readonly QuickAgentModelOption[]
): Record<string, string> | undefined {
  const cleanModel = model.trim()
  const activeModel = cleanModel
    ? models.find((m) => m.id === cleanModel)
    : (models.find((m) => m.isDefault) ?? models[0])
  const supportsEffort = Boolean(activeModel && activeModel.efforts.length > 0)
  const cleanEffort =
    supportsEffort && effort.trim() && activeModel?.efforts.some((e) => e.value === effort.trim())
      ? effort.trim()
      : ''
  const next: Record<string, string> = {}
  if (cleanModel) {
    next.model = cleanModel
  }
  if (cleanEffort) {
    next.effort = cleanEffort
  }
  return Object.keys(next).length > 0 ? next : undefined
}
