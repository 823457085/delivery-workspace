import React, { useCallback } from 'react'
import { Plus, Settings, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  DeliveryEmpty,
  DeliveryMetricStrip,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'
import {
  JenkinsBindingModal,
  JenkinsSettingsModal,
  ManualDeploymentModal,
  YunxiaoSettingsModal
} from './deployments/DeploymentConfigModals'
import { JenkinsDeployModal, YunxiaoDeployModal } from './deployments/DeploymentDeployModals'
import { CloudEnvCard, JenkinsEnvCard } from './deployments/DeploymentEnvCard'
import { DeploymentProjectSidebar } from './deployments/DeploymentProjectSidebar'
import { DeploymentRunConsole } from './deployments/DeploymentRunConsole'
import {
  buildJenkinsJobUrl,
  isRunPollable,
  type DeploymentRun
} from './deployments/deployments-types'
import { useDeploymentsController } from './deployments/useDeploymentsController'

export function DeploymentsView({ liveTick }: { liveTick: number }): React.JSX.Element {
  const c = useDeploymentsController(liveTick)
  const totalCloudEnvs = c.nativeProjects.reduce((sum, p) => sum + p.environments.length, 0)
  const totalJenkinsEnvs = c.dashboard?.bindings.length ?? 0
  const activeRuns = (c.dashboard?.runs ?? []).filter(isRunPollable).length
  const configuredJenkins = Boolean(c.dashboard?.config.hasToken)
  const configuredCloud = Boolean(c.dashboard?.yunxiao?.hasToken)

  const selectedCloudBindings = c.selectedProject
    ? (c.nativeMap.get(c.selectedProject.id)?.environments ?? [])
    : []
  const selectedJenkinsBindings = c.selectedProject ? c.bindingsFor(c.selectedProject.id) : []
  const visibleCloudBindings = c.providerFilter === 'jenkins' ? [] : selectedCloudBindings
  const visibleJenkinsBindings = c.providerFilter === 'yunxiao' ? [] : selectedJenkinsBindings

  const { setSelectedRun, setDashboard } = c
  const handleRunUpdated = useCallback(
    (updated: DeploymentRun) => {
      setSelectedRun((prev) => (prev?.id === updated.id ? updated : prev))
      setDashboard((prev) =>
        prev ? { ...prev, runs: prev.runs.map((r) => (r.id === updated.id ? updated : r)) } : prev
      )
    },
    [setDashboard, setSelectedRun]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DeliveryViewHeader
        title="部署发布 · 云效 & Jenkins"
        subtitle={
          c.dashboard?.config.baseUrl
            ? `Jenkins: ${c.dashboard.config.baseUrl} · 云效 Token: ${configuredCloud ? '已配置' : '未配置'}`
            : '统一发起云效与 Jenkins 多环境发布，支持参数配置与实时结构化日志检索'
        }
        onRefresh={() => void c.load()}
        refreshing={c.loading}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => {
                c.setCloudTarget(null)
                c.setCloudSettingsOpen(true)
              }}
            >
              <Settings className="size-3" />
              云效设置
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={!configuredJenkins || c.checkingConn}
              onClick={() => void c.handleCheckConnection()}
            >
              <ShieldCheck className="size-3" />
              {c.checkingConn ? '检测中...' : '检查 Jenkins'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-2xs"
              onClick={() => {
                c.setJenkinsForm({
                  baseUrl: c.dashboard?.config.baseUrl || 'https://jenkins.hahabianli.com',
                  username: c.dashboard?.config.username || '',
                  token: ''
                })
                c.setJenkinsSettingsOpen(true)
              }}
            >
              <Settings className="size-3" />
              Jenkins 设置
            </Button>
          </>
        }
      />

      <DeliveryMetricStrip
        items={[
          {
            label: '已接入部署项目',
            value: c.allProjects.filter((p) => c.isConfiguredProject(p.id)).length,
            hint: `共 ${c.allProjects.length} 个候选仓库`
          },
          {
            label: '多环境发布入口',
            value: totalCloudEnvs + totalJenkinsEnvs,
            hint: `云效 ${totalCloudEnvs} · Jenkins ${totalJenkinsEnvs}`
          },
          {
            label: '运行 / 排队中',
            value: activeRuns,
            hint: `历史记录 ${c.dashboard?.runs.length ?? 0} 条`
          },
          {
            label: '平台凭据状态',
            value:
              configuredJenkins && configuredCloud
                ? '双平台就绪'
                : configuredJenkins
                  ? 'Jenkins 就绪'
                  : configuredCloud
                    ? '云效就绪'
                    : '待配置',
            hint: `${configuredJenkins ? 'Jenkins ✓' : 'Jenkins 未配'} · ${configuredCloud ? '云效 ✓' : '云效未配'}`
          }
        ]}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[236px_minmax(0,1fr)]">
        <DeploymentProjectSidebar
          projects={c.visibleProjects}
          selectedProjectId={c.selectedProjectId}
          search={c.search}
          loading={c.loading}
          nativeMap={c.nativeMap}
          bindingsFor={c.bindingsFor}
          onChangeSearch={c.setSearch}
          onSelectProject={c.setSelectedProjectId}
        />

        <main className="scrollbar-sleek flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-foreground">
                {c.selectedProject?.name || '项目部署'}
              </h2>
              <p className="mt-0.5 truncate font-mono text-2xs text-muted-foreground">
                {c.selectedProject?.repository || '从左侧选择一个项目，查看部署环境与实时构建日志'}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 text-2xs"
              disabled={c.allProjects.length === 0}
              onClick={() => {
                c.setManualForm({
                  projectId: c.selectedProject?.id || c.allProjects[0]?.id || '',
                  environment: '',
                  url: ''
                })
                c.setManualOpen(true)
              }}
            >
              <Plus className="size-3.5" />
              添加部署
            </Button>
          </div>

          {!c.selectedProject ? (
            <DeliveryEmpty loading={c.loading} title="请选择左侧项目或点击右上角添加部署" />
          ) : (
            <>
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-semibold text-foreground">
                      部署环境 ({selectedCloudBindings.length + selectedJenkinsBindings.length})
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => c.setProviderFilter('all')}
                        className={cn(
                          'h-6 rounded-md border px-2 text-3xs',
                          c.providerFilter === 'all'
                            ? 'border-foreground/30 bg-accent text-foreground'
                            : 'border-border/70 text-muted-foreground hover:bg-accent/40'
                        )}
                      >
                        全部 {selectedCloudBindings.length + selectedJenkinsBindings.length}
                      </button>
                      {selectedCloudBindings.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => c.setProviderFilter('yunxiao')}
                          className={cn(
                            'h-6 rounded-md border px-2 text-3xs',
                            c.providerFilter === 'yunxiao'
                              ? 'border-foreground/30 bg-accent text-foreground'
                              : 'border-border/70 text-muted-foreground hover:bg-accent/40'
                          )}
                        >
                          云效 {selectedCloudBindings.length}
                        </button>
                      ) : null}
                      {selectedJenkinsBindings.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => c.setProviderFilter('jenkins')}
                          className={cn(
                            'h-6 rounded-md border px-2 text-3xs',
                            c.providerFilter === 'jenkins'
                              ? 'border-foreground/30 bg-accent text-foreground'
                              : 'border-border/70 text-muted-foreground hover:bg-accent/40'
                          )}
                        >
                          Jenkins {selectedJenkinsBindings.length}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-2xs text-muted-foreground hover:text-foreground"
                    onClick={() => void c.openJenkinsBindingEditor(c.selectedProject!)}
                  >
                    + 从 Jenkins 选择任务
                  </Button>
                </div>

                {visibleCloudBindings.length + visibleJenkinsBindings.length === 0 ? (
                  <DeliveryEmpty title="当前筛选下暂无部署环境" />
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {visibleCloudBindings.map((binding) => (
                      <CloudEnvCard
                        key={binding.url}
                        binding={binding}
                        latestRun={c.latestRunForBinding(binding.url)}
                        busy={c.preparingCloudUrl === binding.url}
                        copied={c.copiedKey === binding.url}
                        onDeploy={() => void c.handlePrepareCloud(c.selectedProject!, binding)}
                        onInspectLog={(run) => c.setSelectedRun(run)}
                        onCopy={() => void c.handleCopy(binding.url, binding.url, '云效流水线地址')}
                      />
                    ))}
                    {visibleJenkinsBindings.map((binding) => (
                      <JenkinsEnvCard
                        key={binding.id}
                        binding={binding}
                        baseUrl={c.dashboard?.config.baseUrl}
                        latestRun={c.latestRunForBinding(binding.id)}
                        busy={c.preparingBindingId === binding.id}
                        copied={c.copiedKey === binding.id}
                        onDeploy={() => void c.handlePrepareJenkins(binding)}
                        onInspectLog={(run) => c.setSelectedRun(run)}
                        onCopy={() =>
                          void c.handleCopy(
                            buildJenkinsJobUrl(c.dashboard?.config.baseUrl, binding.jobFullName),
                            binding.id,
                            'Jenkins 任务地址'
                          )
                        }
                        onEdit={() => void c.openJenkinsBindingEditor(c.selectedProject!, binding)}
                        onDelete={() => void c.handleDeleteBinding(binding)}
                      />
                    ))}
                  </div>
                )}
              </section>

              <DeploymentRunConsole
                projectName={c.selectedProject.name}
                runs={c.projectRuns}
                selectedRun={c.selectedRun}
                onSelectRun={c.setSelectedRun}
                onRunUpdated={handleRunUpdated}
                onRefreshDashboard={c.load}
              />
            </>
          )}
        </main>
      </div>

      {c.deployTarget ? (
        <JenkinsDeployModal
          projectName={
            c.allProjects.find((p) => p.id === c.deployTarget!.binding.projectId)?.name ||
            c.deployTarget.binding.projectId
          }
          binding={c.deployTarget.binding}
          job={c.deployTarget.job}
          parameters={c.deployParams}
          onChangeParam={(name, val) => c.setDeployParams((prev) => ({ ...prev, [name]: val }))}
          unknownPrevious={c.latestRunForBinding(c.deployTarget.binding.id)?.status === 'unknown'}
          acknowledgeUnknown={c.deployAckUnknown}
          onChangeAcknowledge={c.setDeployAckUnknown}
          submitting={c.submittingJenkins}
          onClose={() => c.setDeployTarget(null)}
          onSubmit={() => void c.handleSubmitJenkinsDeploy()}
        />
      ) : null}

      {c.cloudTarget?.pipeline ? (
        <YunxiaoDeployModal
          project={c.cloudTarget.project}
          binding={c.cloudTarget.binding}
          pipeline={c.cloudTarget.pipeline}
          branches={c.cloudBranches}
          onChangeBranch={(repo, branch) =>
            c.setCloudBranches((prev) => ({ ...prev, [repo]: branch }))
          }
          unknownPrevious={c.latestRunForBinding(c.cloudTarget.binding.url)?.status === 'unknown'}
          acknowledgeUnknown={c.cloudAckUnknown}
          onChangeAcknowledge={c.setCloudAckUnknown}
          submitting={c.submittingCloud}
          onClose={() => c.setCloudTarget(null)}
          onSubmit={() => void c.handleSubmitCloudDeploy()}
        />
      ) : null}

      {c.manualOpen ? (
        <ManualDeploymentModal
          projects={c.allProjects}
          form={c.manualForm}
          onChange={c.setManualForm}
          saving={c.savingManual}
          onClose={() => c.setManualOpen(false)}
          onSubmit={() => void c.handleSaveManual()}
        />
      ) : null}

      {c.bindingOpen ? (
        <JenkinsBindingModal
          projects={c.dashboard?.projects ?? []}
          jobs={c.jobs}
          jobsLoading={c.jobsLoading}
          form={c.bindingForm}
          onChange={c.setBindingForm}
          onRefreshJobs={() => void c.readJobs()}
          saving={c.savingBinding}
          onClose={() => c.setBindingOpen(false)}
          onSubmit={() => void c.handleSaveBinding()}
        />
      ) : null}

      {c.jenkinsSettingsOpen ? (
        <JenkinsSettingsModal
          configured={configuredJenkins}
          form={c.jenkinsForm}
          onChange={c.setJenkinsForm}
          saving={c.savingJenkinsSettings}
          onClose={() => c.setJenkinsSettingsOpen(false)}
          onSubmit={() => void c.handleSaveJenkinsSettings()}
        />
      ) : null}

      {c.cloudSettingsOpen ? (
        <YunxiaoSettingsModal
          configured={configuredCloud}
          token={c.cloudToken}
          onChangeToken={c.setCloudToken}
          saving={c.savingCloudSettings}
          onClose={() => c.setCloudSettingsOpen(false)}
          onSubmit={() => void c.handleSaveCloudSettings()}
        />
      ) : null}
    </div>
  )
}
