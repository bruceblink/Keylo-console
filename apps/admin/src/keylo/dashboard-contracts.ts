import { z } from 'zod'

import { utcMicros } from './announcement-logic'

export const dashboardRangeSchema = z.enum(['7d', '30d', '13w'])
export type DashboardRange = z.infer<typeof dashboardRangeSchema>

const count = z.number().int().min(0)
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)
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

const windowSchema = z.strictObject({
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

export function dashboardWindowBounds(value: {
  range: DashboardRange
  window_start: string
  observed_at: string
  previous_start: string
}) {
  const { buckets, width } = dimensions[value.range]
  const start = utcMicros(value.window_start)
  const end = utcMicros(value.observed_at)
  const previous = utcMicros(value.previous_start)
  const interval = BigInt(width) * 1000n
  if (
    start === undefined ||
    end === undefined ||
    previous === undefined ||
    end - start !== BigInt(buckets) * interval ||
    start - previous !== BigInt(buckets) * interval
  ) {
    return undefined
  }
  return { start, interval, buckets }
}

function validWindow(value: z.infer<typeof windowSchema>) {
  const bounds = dashboardWindowBounds(value)
  if (!bounds || value.buckets.length !== bounds.buckets) {
    return false
  }
  const { start, interval } = bounds
  if (
    !value.buckets.every(
      (item, index) =>
        utcMicros(item.start) === start + BigInt(index) * interval &&
        utcMicros(item.end) === start + BigInt(index + 1) * interval,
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
}

export const dashboardMetricsSchema = windowSchema
  .extend({ scope: z.literal('organization'), organization_id: z.string().min(1) })
  .refine(validWindow)

/** 平台审计当前只记录成功和失败，拒绝计数和后台事件数均为零。 */
export const platformDashboardMetricsSchema = windowSchema
  .extend({ scope: z.literal('platform') })
  .refine(validWindow)
  .refine((value) =>
    [
      value.current,
      value.previous,
      ...value.buckets.flatMap((item) => [item.current, item.previous]),
    ].every((item) => item.denied === 0 && item.system === 0),
  )

export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>
export type PlatformDashboardMetrics = z.infer<typeof platformDashboardMetricsSchema>
