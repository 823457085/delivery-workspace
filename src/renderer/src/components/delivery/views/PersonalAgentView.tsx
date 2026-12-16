import React, { useEffect, useState } from 'react'
import { ChevronDown, FolderClosed, MessageSquarePlus } from 'lucide-react'
import { openUnifiedNewSessionModal } from '@/components/sidebar/unified-new-session-state'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { PersonalAgentPlan } from '../../../../../shared/delivery/personal-agent-plan'
import {
  DeliveryEmpty,
  DeliverySectionCard,
  DeliveryStatusPill,
  DeliveryViewHeader
} from '../components/DeliveryPrimitives'

type WorkItem = PersonalAgentPlan['items'][number]
function workKey(id: string, t: Translate): string {
  return /^[A-Z][A-Z0-9_]*-\d+$/.test(id) ? id : t('personalAgent.local', 'Local item')
}

function WorkRow({ item, reason }: { item: WorkItem; reason?: string }): React.JSX.Element {
  const t = useTranslate()
  const lanes: Record<string, string> = {
    work: t('personalAgent.work', 'Ready to start'),
    follow: t('personalAgent.follow', 'Follow up'),
    watch: t('personalAgent.watch', 'Tracking'),
    check: t('personalAgent.check', 'To verify'),
    verified: t('personalAgent.verified', 'Verified locally'),
    overview: t('personalAgent.overview', 'Overview'),
    later: t('personalAgent.later', 'Upcoming')
  }

  const date = item.due || item.end
  const summary = reason || item.localNext || item.forecast
  const evidence = [...new Set([item.forecast, ...item.reasons])].filter(
    (text) => text && text !== summary
  )
  const tone = item.level === 'high' ? 'danger' : item.level === 'medium' ? 'warning' : 'neutral'
  const label = reason
    ? item.level === 'high'
      ? t('personalAgent.high', 'High risk')
      : t('personalAgent.attention', 'Needs attention')
    : lanes[item.lane] || t('personalAgent.check', 'To verify')
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-4 hover:bg-accent/40">
        <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
            <DeliveryStatusPill label={label} tone={tone} />
            <span>{workKey(item.id, t)}</span>
            {date ? (
              <span>
                {item.due ? t('personalAgent.due', 'Due') : t('personalAgent.end', 'Planned end')}{' '}
                {date.slice(5).replace('-', '/')}
              </span>
            ) : null}
          </div>
          <h3 className="text-sm font-medium leading-relaxed">{item.title}</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">{summary}</p>
        </div>
        <ChevronDown className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-1 px-4 pb-4 text-xs leading-relaxed [overflow-wrap:anywhere]">
        {reason && item.localNext && item.localNext !== summary ? (
          <p>
            {t('personalAgent.next', 'Next step')}　{item.localNext}
          </p>
        ) : null}
        {evidence.map((text) => (
          <p key={text} className="text-muted-foreground">
            {text}
          </p>
        ))}
      </div>
    </details>
  )
}

function AgentSources({ plan }: { plan: PersonalAgentPlan }): React.JSX.Element {
  const t = useTranslate()
  const { sources, gaps, advisories } = plan
  const counts = [
    [t('personalAgent.unbound', 'Sessions without a project'), sources.unbound],
    [t('personalAgent.codex', 'Standalone Codex sessions'), sources.codex],
    [t('personalAgent.antigravity', 'Standalone Antigravity sessions'), sources.antigravity],
    [t('personalAgent.wecom', 'Forwarded from WeCom'), sources.forwarded]
  ] as const
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <DeliverySectionCard
        title={t('personalAgent.sessions', 'Sessions without Jira')}
        meta={t('personalAgent.projects', 'Projects · {{value}}', {
          value: sources.projects.length
        })}
      >
        {sources.projects.length ? (
          <ul className="divide-y divide-border/60">
            {sources.projects.map((project) => (
              <li key={project.name} className="flex items-start gap-2.5 px-3.5 py-3">
                <FolderClosed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-medium">{project.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {t('personalAgent.conversations', 'Sessions · {{value}}', {
                        value: project.count
                      })}
                    </span>
                  </div>
                  {project.topics.length ? (
                    <p className="text-2xs leading-relaxed text-muted-foreground">
                      {project.topics.join(' · ')}
                    </p>
                  ) : null}
                  {project.active ? (
                    <DeliveryStatusPill
                      label={t('personalAgent.active', 'Active or queued · {{value}}', {
                        value: project.active
                      })}
                      tone="active"
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <DeliveryEmpty
            title={
              gaps.length
                ? t('personalAgent.noData', 'No session data available')
                : t('personalAgent.noSessions', 'No unlinked project sessions')
            }
          />
        )}
      </DeliverySectionCard>
      <DeliverySectionCard title={t('personalAgent.other', 'Other sources')}>
        <dl className="space-y-2.5 px-3.5 py-3 text-xs">
          {counts.map(([name, count]) => (
            <div key={name} className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="tabular-nums">{count ?? '—'}</dd>
            </div>
          ))}
        </dl>
        {advisories.map((note) => (
          <p
            key={note}
            className="px-3.5 pb-3 text-2xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
          >
            {note}
          </p>
        ))}
      </DeliverySectionCard>
    </aside>
  )
}

function AgentOverview({ plan }: { plan: PersonalAgentPlan }): React.JSX.Element {
  const t = useTranslate()
  const { items, alerts, confirmations, nextDay, gaps } = plan
  const today = items.filter((item) => !['later', 'overview', 'verified'].includes(item.lane))
  const byId = new Map(items.map((item) => [item.id, item]))
  const sections = [
    {
      id: 'today',
      label: t('personalAgent.today', 'Today'),
      count: today.length,
      empty: t('personalAgent.emptyToday', 'No priorities for today')
    },
    {
      id: 'alerts',
      label: t('personalAgent.alerts', 'Risks'),
      count: alerts.length,
      empty: t('personalAgent.emptyAlerts', 'No risks flagged')
    },
    {
      id: 'confirm',
      label: t('personalAgent.confirm', 'Decisions'),
      count: confirmations.length,
      empty: t('personalAgent.emptyConfirm', 'No decisions pending')
    },
    {
      id: 'tomorrow',
      label: t('personalAgent.tomorrow', 'Tomorrow'),
      count: nextDay.length,
      empty: t('personalAgent.emptyTomorrow', 'Nothing planned for tomorrow')
    },
    {
      id: 'all',
      label: t('personalAgent.all', 'All work'),
      count: items.length,
      empty: t('personalAgent.emptyAll', 'No work recorded')
    }
  ]
  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto scrollbar-sleek">
      <div className="mx-auto grid max-w-7xl items-start gap-5 py-4 pr-14 pl-4 @2xl:pl-14 @min-[920px]:grid-cols-[minmax(0,1fr)_20rem] @min-[920px]:py-6">
        <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
          <Tabs defaultValue="today">
            <div className="scrollbar-sleek flex h-11 items-center overflow-x-auto overflow-y-hidden border-b border-border px-4">
              <TabsList
                aria-label={t('personalAgent.list', 'Work list')}
                variant="line"
                size="header"
              >
                {sections.map(({ id, label, count }) => (
                  <TabsTrigger key={id} value={id}>
                    {label}
                    <span className="text-2xs tabular-nums text-muted-foreground">{count}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {gaps.length ? (
              <div
                role="status"
                className="space-y-1 border-b border-border px-4 py-3 text-xs text-muted-foreground [overflow-wrap:anywhere]"
              >
                <p className="font-medium text-foreground">
                  {t('personalAgent.partial', 'Some sources are unavailable')}
                </p>
                {gaps.map((gap) => (
                  <p key={gap}>{gap}</p>
                ))}
              </div>
            ) : null}
            {sections.map(({ id, count, empty }) => (
              <TabsContent key={id} value={id}>
                <div className="divide-y divide-border/70">
                  {!count ? (
                    <DeliveryEmpty
                      title={
                        gaps.length
                          ? t('personalAgent.partialEmpty', 'No records in available sources')
                          : empty
                      }
                    />
                  ) : null}
                  {(id === 'today' || id === 'all') &&
                    (id === 'today' ? today : items).map((item) => (
                      <WorkRow key={item.id} item={item} />
                    ))}
                  {id === 'alerts' &&
                    alerts.map((alert) => {
                      const item = byId.get(alert.id)
                      return item ? (
                        <WorkRow key={alert.id} item={item} reason={alert.reason} />
                      ) : (
                        <p key={alert.id} className="p-4 text-sm">
                          {workKey(alert.id, t)}　{alert.reason}
                        </p>
                      )
                    })}
                  {id === 'confirm' &&
                    confirmations.map((action) => (
                      <article
                        key={[
                          action.id,
                          action.repo,
                          action.env,
                          action.version,
                          action.action
                        ].join('/')}
                        className="space-y-1.5 p-4 [overflow-wrap:anywhere]"
                      >
                        <h3 className="text-sm font-medium">
                          {action.action === 'merge'
                            ? t('personalAgent.merge', 'Merge')
                            : t('personalAgent.deploy', 'Deploy')}{' '}
                          · {action.repo}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {[workKey(action.id, t), action.env, action.version]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <p className="text-xs leading-relaxed">{action.next}</p>
                      </article>
                    ))}
                  {id === 'tomorrow' &&
                    nextDay.map((item) => (
                      <article key={item.id} className="space-y-1.5 p-4 [overflow-wrap:anywhere]">
                        <p className="text-2xs text-muted-foreground">
                          {item.group} · {workKey(item.id, t)}
                        </p>
                        <h3 className="text-sm font-medium">{item.title}</h3>
                        <p className="text-xs leading-relaxed text-muted-foreground">{item.next}</p>
                      </article>
                    ))}
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </section>
        <AgentSources plan={plan} />
      </div>
    </div>
  )
}

export function PersonalAgentView(): React.JSX.Element {
  const t = useTranslate()
  const [plan, setPlan] = useState<PersonalAgentPlan | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<'missing' | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    async function load(): Promise<void> {
      setLoading(true)
      setError(null)
      try {
        const read = window.api?.delivery?.getPersonalAgentPlan
        if (!read) {
          throw new Error('PERSONAL_AGENT_UNAVAILABLE')
        }
        const next = await read()
        if (current) {
          setPlan(next)
        }
      } catch (err) {
        if (current) {
          setPlan(null)
          setError(
            err instanceof Error && err.message.includes('PERSONAL_AGENT_UNAVAILABLE')
              ? 'missing'
              : 'failed'
          )
        }
      }
      if (current) {
        setLoading(false)
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [refresh])

  const reload = (): void => setRefresh((value) => value + 1)
  const time =
    plan &&
    new Date(plan.checkedAt).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Singapore'
    })
  return (
    <>
      <DeliveryViewHeader
        title={t('personalAgent.name', 'Personal agent')}
        badge={plan && <span className="text-2xs text-muted-foreground">V{plan.version}</span>}
        subtitle={
          plan
            ? t('personalAgent.updated', '{{day}} · Updated at {{time}}', { day: plan.today, time })
            : undefined
        }
        onRefresh={error ? undefined : reload}
        refreshing={loading}
        actions={
          plan && (
            <Button
              type="button"
              size="toolbar"
              onClick={() =>
                openUnifiedNewSessionModal({
                  mode: 'chat',
                  prompt: '使用 $lzr-day 接管今天。盘点并推进本地工作，所有外部操作等我确认。'
                })
              }
            >
              <MessageSquarePlus className="size-3.5" />
              {t('personalAgent.takeOver', 'Take over today')}
            </Button>
          )
        }
      />
      {error ? (
        <DeliveryEmpty
          title={
            error === 'missing'
              ? t(
                  'personalAgent.unavailable',
                  'Personal agent unavailable. Check that lzr-day is installed.'
                )
              : t('personalAgent.failed', 'Failed to load')
          }
          action={
            <Button type="button" variant="outline" size="sm" onClick={reload}>
              {t('personalAgent.retry', 'Retry')}
            </Button>
          }
        />
      ) : plan ? (
        <AgentOverview plan={plan} />
      ) : (
        <DeliveryEmpty title={t('personalAgent.loading', 'Reviewing today’s work…')} loading />
      )}
    </>
  )
}
