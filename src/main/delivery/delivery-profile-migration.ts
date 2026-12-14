import type { PersistedState } from '../../shared/orca-profiles/persisted-state-types'

export function applyDeliveryWorkspaceProfileDefaults(
  state: PersistedState,
  runtime: { loadNeedsSave: boolean }
): PersistedState {
  if (state.settings.deliveryRailDebloatedV1 === true) {
    return state
  }
  runtime.loadNeedsSave = true
  return {
    ...state,
    settings: {
      ...state.settings,
      showDeliveryButton: true,
      showTasksButton: false,
      showAutomationsButton: false,
      showMobileButton: false,
      showArtifactsButton: false,
      showSkillsButton: false,
      showPluginsButton: false,
      botsEnabled: false,
      telemetry: state.settings.telemetry
        ? { ...state.settings.telemetry, optedIn: false }
        : state.settings.telemetry,
      deliveryRailDebloatedV1: true
    },
    ui: {
      ...state.ui,
      setupGuideSidebarDismissed: true,
      usagePercentageDisplayChangeNoticeDismissed: true,
      statusBarCompactChangeNoticeDismissed: true,
      projectOrderManualDefaultNoticeDismissed: true,
      pluginsAlphaNoticeDismissed: true,
      worktreeCardsUpdateNoticeSeen: true,
      worktreeCardsIntroNoticeSeen: true,
      worktreeCardsV2IntroNoticeSeen: true,
      claudeDiffPanelNoticeSeen: true
    }
  }
}
