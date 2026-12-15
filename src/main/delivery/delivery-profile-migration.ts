import type { PersistedState } from '../../shared/orca-profiles/persisted-state-types'

export function applyDeliveryWorkspaceProfileDefaults(
  state: PersistedState,
  runtime: { loadNeedsSave: boolean }
): PersistedState {
  let next = state
  if (next.settings.deliveryRailDebloatedV1 !== true) {
    runtime.loadNeedsSave = true
    next = {
      ...next,
      settings: {
        ...next.settings,
        showDeliveryButton: true,
        showTasksButton: false,
        showAutomationsButton: false,
        showMobileButton: false,
        showArtifactsButton: false,
        showSkillsButton: false,
        showPluginsButton: false,
        botsEnabled: false,
        telemetry: next.settings.telemetry
          ? { ...next.settings.telemetry, optedIn: false }
          : next.settings.telemetry,
        deliveryRailDebloatedV1: true
      },
      ui: {
        ...next.ui,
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
  if (next.settings.deliveryChatSurfaceDefaultedV1 !== true) {
    runtime.loadNeedsSave = true
    const shouldSwitchToChat =
      next.settings.agentDefaultSurfaceChosen !== true &&
      next.settings.agentDefaultSurface !== 'chat'
    next = {
      ...next,
      settings: {
        ...next.settings,
        ...(shouldSwitchToChat ? { agentDefaultSurface: 'chat' as const } : {}),
        deliveryChatSurfaceDefaultedV1: true
      }
    }
  }
  return next
}
