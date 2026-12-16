import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const personalAgentPlanSchema = lazyZodSchema(() => {
  const text = z.string()
  const id = text.min(1)
  const count = z.int().nonnegative()
  const sourceCount = count.nullish().transform((value) => value ?? null)
  const item = z
    .object({
      id,
      title: text,
      lane: text,
      level: text,
      stage: text.default(''),
      due: text.default(''),
      end: text.default(''),
      forecast: text,
      reasons: z.array(text),
      localNext: text.optional(),
      next: text.default('')
    })
    .transform(({ next, localNext, ...fields }) => ({ ...fields, localNext: localNext || next }))
  const project = z.object({
    name: text,
    count,
    active: count,
    latest: text.default(''),
    topics: z.array(text)
  })

  return z.object({
    version: text.min(1),
    today: text.min(1),
    checkedAt: text.min(1),
    tomorrow: text.min(1),
    items: z.array(item),
    alerts: z.array(z.object({ id, level: text, reason: text })),
    nextDay: z.array(z.object({ id, title: text, group: text, next: text })),
    confirmations: z.array(
      z.object({
        id,
        repo: text,
        env: text,
        version: text,
        next: text,
        action: z.enum(['merge', 'deploy'])
      })
    ),
    gaps: z.array(text),
    advisories: z.array(text),
    sources: z.object({
      unbound: sourceCount,
      codex: sourceCount,
      antigravity: sourceCount,
      forwarded: sourceCount,
      projects: z.array(project)
    })
  })
})

export type PersonalAgentPlan = z.infer<typeof personalAgentPlanSchema>
