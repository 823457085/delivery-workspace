import { useState } from 'react'
import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { deliveryMutate } from '../../lib/delivery-client'
import {
  isRunActive,
  type DeploymentBinding,
  type DeploymentDashboard,
  type DeploymentProject,
  type DeploymentRun,
  type JenkinsJob,
  type NativeCloudEnvironment,
  type YunxiaoPipeline
} from './deployments-types'

export function useDeploymentTriggerActions({
  dashboard,
  load,
  readJobs,
  latestRunForBinding,
  setSelectedRun,
  onNeedCloudToken
}: {
  dashboard: DeploymentDashboard | null
  load: () => Promise<void>
  readJobs: () => Promise<JenkinsJob[] | null>
  latestRunForBinding: (bindingId: string) => DeploymentRun | undefined
  setSelectedRun: (run: DeploymentRun | null) => void
  onNeedCloudToken: () => void
}) {
  const [deployTarget, setDeployTarget] = useState<{
    binding: DeploymentBinding
    job: JenkinsJob
  } | null>(null)
  const [deployParams, setDeployParams] = useState<Record<string, string | boolean>>({})
  const [deployAckUnknown, setDeployAckUnknown] = useState(false)
  const [preparingBindingId, setPreparingBindingId] = useState('')
  const [submittingJenkins, setSubmittingJenkins] = useState(false)

  const [cloudTarget, setCloudTarget] = useState<{
    project: DeploymentProject
    binding: NativeCloudEnvironment
    pipeline?: YunxiaoPipeline
  } | null>(null)
  const [cloudBranches, setCloudBranches] = useState<Record<string, string>>({})
  const [cloudAckUnknown, setCloudAckUnknown] = useState(false)
  const [preparingCloudUrl, setPreparingCloudUrl] = useState('')
  const [submittingCloud, setSubmittingCloud] = useState(false)

  const handlePrepareJenkins = async (binding: DeploymentBinding): Promise<void> => {
    if (preparingBindingId || submittingJenkins || isRunActive(latestRunForBinding(binding.id))) {
      return
    }
    setPreparingBindingId(binding.id)
    try {
      const list = await readJobs()
      if (!list) {
        return
      }
      const job = list.find((item) => item.fullName === binding.jobFullName)
      if (!job) {
        toast.error('未读取到关联的 Jenkins 任务，请检查连接或重新关联')
        return
      }
      setDeployParams(
        Object.fromEntries(
          job.parameters.map((p) => [
            p.name,
            p.type === 'boolean'
              ? p.defaultValue === true
              : p.type === 'password'
                ? ''
                : typeof p.defaultValue === 'string'
                  ? p.defaultValue
                  : p.type === 'choice'
                    ? (p.choices?.[0] ?? '')
                    : ''
          ])
        )
      )
      setDeployAckUnknown(false)
      setDeployTarget({ binding, job })
    } finally {
      setPreparingBindingId('')
    }
  }

  const handleSubmitJenkinsDeploy = async (): Promise<void> => {
    if (!deployTarget || submittingJenkins) {
      return
    }
    const { binding } = deployTarget
    const prevUnknown = latestRunForBinding(binding.id)?.status === 'unknown'
    setSubmittingJenkins(true)
    try {
      const run = await deliveryMutate<DeploymentRun>('/api/deployments/runs', {
        body: {
          bindingId: binding.id,
          requestId: createNonSecureContextUuid(),
          parameters: { ...deployParams },
          ...(prevUnknown ? { acknowledgeUnknown: true } : {})
        },
        confirmed: true
      })
      setDeployTarget(null)
      await load()
      setSelectedRun(run)
      if (run.status === 'unknown') {
        toast.warning(run.error || '发布结果待确认，请核对 Jenkins 后再决定是否重试')
      } else {
        toast.success(`已提交 ${binding.environment} 部署请求`)
      }
    } catch (error) {
      setDeployTarget(null)
      toast.error(error instanceof Error ? error.message : '触发 Jenkins 部署失败')
      await load()
    } finally {
      setSubmittingJenkins(false)
    }
  }

  const handlePrepareCloud = async (
    project: DeploymentProject,
    binding: NativeCloudEnvironment
  ): Promise<void> => {
    if (preparingCloudUrl || submittingCloud || isRunActive(latestRunForBinding(binding.url))) {
      return
    }
    if (!dashboard?.yunxiao?.hasToken) {
      setCloudTarget({ project, binding })
      onNeedCloudToken()
      return
    }
    setPreparingCloudUrl(binding.url)
    try {
      const pipeline = await deliveryMutate<YunxiaoPipeline>('/api/deployments/yunxiao/prepare', {
        body: { projectId: project.id, environment: binding.environment },
        confirmed: true
      })
      setCloudBranches(Object.fromEntries(pipeline.sources.map((s) => [s.repo, s.branch])))
      setCloudAckUnknown(false)
      setCloudTarget({ project, binding, pipeline })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '读取云效流水线信息失败')
    } finally {
      setPreparingCloudUrl('')
    }
  }

  const handleSubmitCloudDeploy = async (): Promise<void> => {
    if (!cloudTarget?.pipeline || submittingCloud) {
      return
    }
    setSubmittingCloud(true)
    try {
      const run = await deliveryMutate<DeploymentRun>('/api/deployments/yunxiao/runs', {
        body: {
          requestId: createNonSecureContextUuid(),
          projectId: cloudTarget.project.id,
          environment: cloudTarget.binding.environment,
          branches: { ...cloudBranches },
          acknowledgeUnknown: cloudAckUnknown
        },
        confirmed: true
      })
      setCloudTarget(null)
      await load()
      setSelectedRun(run)
      if (run.status === 'unknown') {
        toast.warning(run.error || '云效提交结果待核对，请勿重复提交')
      } else {
        toast.success(`已提交云效 ${cloudTarget.binding.environment} 部署请求`)
      }
    } catch (error) {
      setCloudTarget(null)
      toast.error(error instanceof Error ? error.message : '提交云效部署失败')
      await load()
    } finally {
      setSubmittingCloud(false)
    }
  }

  return {
    deployTarget,
    setDeployTarget,
    deployParams,
    setDeployParams,
    deployAckUnknown,
    setDeployAckUnknown,
    preparingBindingId,
    submittingJenkins,
    cloudTarget,
    setCloudTarget,
    cloudBranches,
    setCloudBranches,
    cloudAckUnknown,
    setCloudAckUnknown,
    preparingCloudUrl,
    submittingCloud,
    handlePrepareJenkins,
    handleSubmitJenkinsDeploy,
    handlePrepareCloud,
    handleSubmitCloudDeploy
  }
}
