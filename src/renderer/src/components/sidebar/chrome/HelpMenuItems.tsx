import React from 'react'
import { Keyboard, RotateCw } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { HelpMenuDividers, SetupMilestones } from './help-menu-controller'
import { appStoreActions } from '@/store/actions'

export function MilestonesMenuItemContent(_props: {
  milestones: SetupMilestones
  progress?: 'ring' | 'badge'
}): React.JSX.Element | null {
  return null
}

export function HelpMenuItems({
  dividers,
  isRestartingOrca,
  onRestartOrca
}: {
  milestones: SetupMilestones | null
  dividers: HelpMenuDividers
  isRestartingOrca: boolean
  onRestartOrca: () => void
  onOpenFeedback: () => void
  lastShowOnboardingAtRef: React.RefObject<number>
}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsPage = appStoreActions.openSettingsPage
  const openSettingsTarget = appStoreActions.openSettingsTarget

  const openShortcutsSettings = (): void => {
    openSettingsTarget({ pane: 'shortcuts', repoId: null })
    openSettingsPage()
  }

  const innerSeparator = dividers === 'default' ? <DropdownMenuSeparator /> : null

  return (
    <>
      <DropdownMenuItem onSelect={openShortcutsSettings}>
        <Keyboard className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.e565171a7c', 'Keyboard Shortcuts')}
      </DropdownMenuItem>
      {innerSeparator}
      <DropdownMenuItem onSelect={onRestartOrca} disabled={isRestartingOrca}>
        <RotateCw className="size-3.5" />
        重启 Delivery Workspace
      </DropdownMenuItem>
    </>
  )
}
