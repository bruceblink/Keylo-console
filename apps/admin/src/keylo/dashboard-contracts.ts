import { z } from 'zod'

export const dashboardRangeSchema = z.enum(['7d', '30d', '13w'])
export type DashboardRange = z.infer<typeof dashboardRangeSchema>

const count = z.number().int().min(0)
const timestamp = z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/)
const counts = z
  .strictObject({
    total: count,
    success: count,
    failed: count,
    denied: count,
    system: count,
  })
  .refine(
    (value) =>
      value.total === value.success + value.failed + value.denied && value.system <= value.total,
  )
const bucket = z.strictObject({
  start: timestamp,
  end: timestamp,
  current: counts,
  previous: counts,
})

const day = 86_400_000
const dimensions = {
  '7d': { buckets: 7, width: day },
  '30d': { buckets: 30, width: day },
  '13w': { buckets: 13, width: 7 * day },
} as const

export const dashboardMetricsSchema = z
  .strictObject({
    scope: z.literal('organization'),
    organization_id: z.string().min(1),
    range: dashboardRangeSchema,
    status: z.literal('available'),
    basis: z.literal('recorded_audit_events'),
    coverage: z.literal('unknown'),
    observed_at: timestamp,
    window_start: timestamp,
    previous_start: timestamp,
    current: counts,
    previous: counts,
    buckets: z.array(bucket).min(7).max(30),
  })
  .refine((value) => {
    const { buckets, width } = dimensions[value.range]
    const start = Date.parse(value.window_start)
    const end = Date.parse(value.observed_at)
    if (
      value.buckets.length !== buckets ||
      end - start !== buckets * width ||
      start - Date.parse(value.previous_start) !== buckets * width
    ) {
      return false
    }
    if (
      !value.buckets.every(
        (item, index) =>
          Date.parse(item.start) === start + index * width &&
          Date.parse(item.end) === start + (index + 1) * width,
      )
    ) {
      return false
    }
    const keys = ['total', 'success', 'failed', 'denied', 'system'] as const
    return keys.every(
      (key) =>
        value.current[key] === value.buckets.reduce((sum, item) => sum + item.current[key], 0) &&
        value.previous[key] === value.buckets.reduce((sum, item) => sum + item.previous[key], 0),
    )
  })

export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>
