import { Folders } from 'lucide-react'
import { PROJECT_SETTINGS_SECTION_ID } from './settings-navigation-types'
import { useTranslate } from '@/i18n/use-translate'
import type { SettingsSetupGuideProgress } from '../setup-guide/settings-setup-guide-progress'

export function SettingsSidebarFooter({
  count,
  activeSectionId,
  onSelect,
  onPreload,
  navItemClassName
}: {
  count: number
  activeSectionId: string
  progress: SettingsSetupGuideProgress | null
  onSelect: (sectionId: string) => void
  onPreload?: (sectionId: string) => void
  navItemClassName: (active: boolean) => string
}): React.JSX.Element {
  const t = useTranslate()
  const projectsActive = activeSectionId === PROJECT_SETTINGS_SECTION_ID
  return (
    <div className="shrink-0 border-t border-worktree-sidebar-border px-3 py-2">
      <button
        type="button"
        aria-current={projectsActive ? 'page' : undefined}
        data-current={projectsActive ? 'true' : undefined}
        onPointerEnter={() => onPreload?.(PROJECT_SETTINGS_SECTION_ID)}
        onFocus={() => onPreload?.(PROJECT_SETTINGS_SECTION_ID)}
        onClick={() => onSelect(PROJECT_SETTINGS_SECTION_ID)}
        className={navItemClassName(projectsActive)}
      >
        <Folders className="size-4 shrink-0" />
        <span className="wrap-anywhere">
          {t('settings.breadcrumb.projectSettings', 'Project Settings')}
        </span>
        <span className="ml-auto text-xs tabular-nums text-worktree-sidebar-foreground/65">
          {count}
        </span>
      </button>
    </div>
  )
}
