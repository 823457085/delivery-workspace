import { useState } from 'react'
import { toast } from 'sonner'
import { deliveryMutate } from '../../lib/delivery-client'
import type {
  DeploymentBinding,
  DeploymentDashboard,
  DeploymentProject,
  JenkinsJob
} from './deployments-types'

export function useDeploymentConfigModals({
  dashboard,
  load,
  readJobs,
  setJobs,
  setSearch,
  setSelectedProjectId,
  onCloudSaved
}: {
  dashboard: DeploymentDashboard | null
  load: () => Promise<void>
  readJobs: () => Promise<JenkinsJob[] | null>
  setJobs: (jobs: JenkinsJob[]) => void
  setSearch: (v: string) => void
  setSelectedProjectId: (v: string) => void
  onCloudSaved: () => Promise<void>
}) {
  const [jenkinsSettingsOpen, setJenkinsSettingsOpen] = useState(false)
  const [jenkinsForm, setJenkinsForm] = useState({ baseUrl: '', username: '', token: '' })
  const [savingJenkinsSettings, setSavingJenkinsSettings] = useState(false)

  const [cloudSettingsOpen, setCloudSettingsOpen] = useState(false)
  const [cloudToken, setCloudToken] = useState('')
  const [savingCloudSettings, setSavingCloudSettings] = useState(false)

  const [manualOpen, setManualOpen] = useState(false)
  const [manualForm, setManualForm] = useState({ projectId: '', environment: '', url: '' })
  const [savingManual, setSavingManual] = useState(false)

  const [bindingOpen, setBindingOpen] = useState(false)
  const [bindingForm, setBindingForm] = useState({
    id: '',
    projectId: '',
    environment: '',
    jobFullName: ''
  })
  const [savingBinding, setSavingBinding] = useState(false)

  const openJenkinsBindingEditor = async (
    project: DeploymentProject,
    binding?: DeploymentBinding
  ): Promise<void> => {
    if (!dashboard?.config.hasToken) {
      toast.info('请先配置 Jenkins 连接')
      setJenkinsForm({
        baseUrl: dashboard?.config.baseUrl || 'https://jenkins.hahabianli.com',
        username: dashboard?.config.username || '',
        token: ''
      })
      setJenkinsSettingsOpen(true)
      return
    }
    const dashboardProjects = dashboard?.projects ?? []
    const validProjectId = dashboardProjects.some((p) => p.id === project.id)
      ? project.id
      : (dashboardProjects[0]?.id ?? '')
    setBindingForm({
      id: binding?.id || '',
      projectId: validProjectId,
      environment: binding?.environment || '',
      jobFullName: binding?.jobFullName || ''
    })
    setBindingOpen(true)
    await readJobs()
  }

  const handleDeleteBinding = async (binding: DeploymentBinding): Promise<void> => {
    if (!window.confirm(`确认解除「${binding.environment}」与 ${binding.jobFullName} 的关联？`)) {
      return
    }
    try {
      await deliveryMutate('/api/deployments/bindings/delete', {
        body: { id: binding.id },
        confirmed: true
      })
      toast.success('已解除流水线关联')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '解除关联失败')
    }
  }

  const handleSaveBinding = async (): Promise<void> => {
    setSavingBinding(true)
    try {
      await deliveryMutate('/api/deployments/bindings', {
        body: {
          ...(bindingForm.id ? { id: bindingForm.id } : {}),
          projectId: bindingForm.projectId,
          environment: bindingForm.environment.trim(),
          jobFullName: bindingForm.jobFullName
        },
        confirmed: true
      })
      setBindingOpen(false)
      toast.success('流水线关联已保存')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存关联失败')
    } finally {
      setSavingBinding(false)
    }
  }

  const handleSaveManual = async (): Promise<void> => {
    setSavingManual(true)
    try {
      const targetProjectId = manualForm.projectId
      await deliveryMutate('/api/deployments/bindings/manual', {
        body: {
          projectId: targetProjectId,
          environment: manualForm.environment.trim(),
          url: manualForm.url.trim()
        },
        confirmed: true
      })
      setManualOpen(false)
      setSearch('')
      await load()
      setSelectedProjectId(targetProjectId)
      toast.success('部署配置已添加')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '添加部署失败')
    } finally {
      setSavingManual(false)
    }
  }

  const handleSaveJenkinsSettings = async (): Promise<void> => {
    setSavingJenkinsSettings(true)
    try {
      await deliveryMutate('/api/deployments/config', {
        body: {
          baseUrl: jenkinsForm.baseUrl.trim(),
          username: jenkinsForm.username.trim(),
          ...(jenkinsForm.token.trim() ? { token: jenkinsForm.token.trim() } : {})
        },
        confirmed: true
      })
      setJenkinsForm((prev) => ({ ...prev, token: '' }))
      setJenkinsSettingsOpen(false)
      setJobs([])
      toast.success('Jenkins 连接已保存')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存 Jenkins 配置失败')
    } finally {
      setSavingJenkinsSettings(false)
    }
  }

  const handleSaveCloudSettings = async (): Promise<void> => {
    setSavingCloudSettings(true)
    try {
      await deliveryMutate('/api/deployments/yunxiao/config', {
        body: { token: cloudToken.trim() },
        confirmed: true
      })
      setCloudToken('')
      setCloudSettingsOpen(false)
      toast.success('云效连接已保存')
      await load()
      await onCloudSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存云效配置失败')
    } finally {
      setSavingCloudSettings(false)
    }
  }

  return {
    jenkinsSettingsOpen,
    setJenkinsSettingsOpen,
    jenkinsForm,
    setJenkinsForm,
    savingJenkinsSettings,
    cloudSettingsOpen,
    setCloudSettingsOpen,
    cloudToken,
    setCloudToken,
    savingCloudSettings,
    manualOpen,
    setManualOpen,
    manualForm,
    setManualForm,
    savingManual,
    bindingOpen,
    setBindingOpen,
    bindingForm,
    setBindingForm,
    savingBinding,
    openJenkinsBindingEditor,
    handleDeleteBinding,
    handleSaveBinding,
    handleSaveManual,
    handleSaveJenkinsSettings,
    handleSaveCloudSettings
  }
}
