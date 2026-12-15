import { deliveryMutate } from '../../lib/delivery-client'
import type { LocalProjectItem } from '../ProjectGitInspector'
import type { ProjectRepoFilterMode } from './ProjectRepoListSidebar'

export function filterLocalProjects(
  projects: readonly LocalProjectItem[],
  query: string,
  filterMode: ProjectRepoFilterMode
): LocalProjectItem[] {
  const q = query.trim().toLowerCase()
  return projects.filter((p) => {
    if (filterMode === 'dirty' && p.clean) {
      return false
    }
    if (filterMode === 'ahead' && p.ahead <= 0) {
      return false
    }
    if (!q) {
      return true
    }
    return (
      (p.displayName || '').toLowerCase().includes(q) ||
      (p.folderName || '').toLowerCase().includes(q) ||
      (p.branch || '').toLowerCase().includes(q) ||
      (p.repository || '').toLowerCase().includes(q) ||
      p.path.toLowerCase().includes(q)
    )
  })
}

export async function requestProjectCommitAssist(repoPath: string): Promise<string | null> {
  const res = await deliveryMutate<{
    assist?: {
      suggestedSubject?: string
      suggestedBody?: string
      suggestedMessage?: string
    }
    subject?: string
    body?: string
    message?: string
  }>('/api/projects/git/action', {
    body: { path: repoPath, action: 'commit-assist' },
    confirmed: true
  })
  return (
    res.assist?.suggestedMessage ||
    [res.assist?.suggestedSubject, res.assist?.suggestedBody].filter(Boolean).join('\n\n') ||
    res.message ||
    [res.subject, res.body].filter(Boolean).join('\n\n') ||
    null
  )
}
