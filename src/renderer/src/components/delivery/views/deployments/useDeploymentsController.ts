import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { deliveryGet, deliveryMutate } from '../../lib/delivery-client'
import {
  isRunPollable,
  mergeDeploymentProjects,
  type DeploymentDashboard,
  type DeploymentRun,
  type JenkinsJob,
  type NativeDeploymentProject
} from './deployments-types'
import { useDeploymentConfigModals } from './useDeploymentConfigModals'
import { useDeploymentTriggerActions } from './useDeploymentTriggerActions'

export function useDeploymentsController(liveTick: number) {
  const [loading, setLoading] = useState(true)
  const [dashboard, setDashboard] = useState<DeploymentDashboard | null>(null)
  const [nativeProjects, setNativeProjects] = useState<NativeDeploymentProject[]>([])
  const [search, setSearch] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [providerFilter, setProviderFilter] = useState<'all' | 'yunxiao' | 'jenkins'>('all')
  const [selectedRun, setSelectedRun] = useState<DeploymentRun | null>(null)
  const [copiedKey, setCopiedKey] = useState('')
  const [checkingConn, setCheckingConn] = useState(false)
  const [jobs, setJobs] = useState<JenkinsJob[]>([])
  const [jobsLoading, setJobsLoading] = useState(false)
  const openCloudSettingsRef = useRef<() => void>(() => {})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [dash, links] = await Promise.all([
        deliveryGet<DeploymentDashboard>('/api/deployments'),
        deliveryGet<NativeDeploymentProject[]>('/api/deployments/links').catch(() => [])
      ])
      setDashboard(dash)
      setNativeProjects(Array.isArray(links) ? links : [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取部署数据失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, liveTick])

  useEffect(() => {
    if (!dashboard?.runs.some(isRunPollable)) {
      return
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void load()
      }
    }, 5000)
    return () => window.clearInterval(timer)
  }, [dashboard?.runs, load])

  const allProjects = useMemo(
    () => mergeDeploymentProjects(dashboard?.projects ?? [], nativeProjects),
    [dashboard?.projects, nativeProjects]
  )
  const nativeMap = useMemo(() => new Map(nativeProjects.map((p) => [p.id, p])), [nativeProjects])
  const bindingsFor = useCallback(
    (projectId: string) => (dashboard?.bindings ?? []).filter((b) => b.projectId === projectId),
    [dashboard?.bindings]
  )
  const isConfiguredProject = useCallback(
    (id: string) => bindingsFor(id).length > 0 || Boolean(nativeMap.get(id)?.environments.length),
    [bindingsFor, nativeMap]
  )

  const visibleProjects = useMemo(() => {
    const term = search.trim().toLowerCase()
    return allProjects.filter((p) => {
      if (!isConfiguredProject(p.id)) {
        return false
      }
      if (!term) {
        return true
      }
      return (
        p.name.toLowerCase().includes(term) ||
        p.repository.toLowerCase().includes(term) ||
        p.paths.some((x) => x.toLowerCase().includes(term))
      )
    })
  }, [allProjects, isConfiguredProject, search])

  useEffect(() => {
    if (!visibleProjects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(visibleProjects[0]?.id ?? '')
    }
  }, [visibleProjects, selectedProjectId])

  const selectedProject = useMemo(
    () => visibleProjects.find((p) => p.id === selectedProjectId) ?? null,
    [visibleProjects, selectedProjectId]
  )
  const projectRuns = useMemo(() => {
    if (!selectedProject) {
      return []
    }
    return [...(dashboard?.runs ?? [])]
      .filter((r) => r.projectId === selectedProject.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [dashboard?.runs, selectedProject])

  useEffect(() => {
    if (!selectedProject) {
      setSelectedRun(null)
      return
    }
    setSelectedRun((prev) => {
      if (prev && prev.projectId === selectedProject.id) {
        const fresh = projectRuns.find((r) => r.id === prev.id)
        if (fresh) {
          return fresh
        }
      }
      return projectRuns[0] ?? null
    })
  }, [selectedProject, projectRuns])

  const latestRunForBinding = useCallback(
    (bindingId: string) =>
      (dashboard?.runs ?? [])
        .filter((r) => r.bindingId === bindingId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0],
    [dashboard?.runs]
  )

  const readJobs = useCallback(async (): Promise<JenkinsJob[] | null> => {
    setJobsLoading(true)
    try {
      const list = await deliveryGet<JenkinsJob[]>('/api/deployments/jobs')
      setJobs(list)
      return list
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取 Jenkins 任务列表失败')
      return null
    } finally {
      setJobsLoading(false)
    }
  }, [])

  const handleCopy = async (text: string, key: string, label: string): Promise<void> => {
    if (!text) {
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1500)
      toast.success(`已复制${label}`)
    } catch {
      toast.error('剪贴板写入失败')
    }
  }

  const handleCheckConnection = async (): Promise<void> => {
    setCheckingConn(true)
    try {
      const res = await deliveryMutate<{ message?: string }>('/api/deployments/connection/check', {
        body: {},
        confirmed: true
      })
      toast.success(res.message || 'Jenkins 连接正常')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '连接检测失败')
    } finally {
      setCheckingConn(false)
    }
  }

  const triggers = useDeploymentTriggerActions({
    dashboard,
    load,
    readJobs,
    latestRunForBinding,
    setSelectedRun,
    onNeedCloudToken: () => openCloudSettingsRef.current()
  })

  const configModals = useDeploymentConfigModals({
    dashboard,
    load,
    readJobs,
    setJobs,
    setSearch,
    setSelectedProjectId,
    onCloudSaved: async () => {
      if (triggers.cloudTarget && !triggers.cloudTarget.pipeline) {
        await triggers.handlePrepareCloud(
          triggers.cloudTarget.project,
          triggers.cloudTarget.binding
        )
      }
    }
  })
  openCloudSettingsRef.current = () => configModals.setCloudSettingsOpen(true)

  return {
    loading,
    dashboard,
    setDashboard,
    nativeProjects,
    search,
    setSearch,
    selectedProjectId,
    setSelectedProjectId,
    providerFilter,
    setProviderFilter,
    selectedRun,
    setSelectedRun,
    copiedKey,
    checkingConn,
    jobs,
    jobsLoading,
    ...triggers,
    ...configModals,
    load,
    allProjects,
    nativeMap,
    bindingsFor,
    isConfiguredProject,
    visibleProjects,
    selectedProject,
    projectRuns,
    latestRunForBinding,
    readJobs,
    handleCopy,
    handleCheckConnection
  }
}
