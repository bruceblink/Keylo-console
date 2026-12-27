import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { dashboardRangeSchema, dashboardWindowBounds } from './dashboard-contracts'

const count = z.number().int().min(0)
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)
const devices = z.strictObject({ desktop: count, mobile: count, tablet: count, unknown: count })
const successful = {
  successful: count,
  distinct_users: count,
  devices,
}

const successPeriod = z.strictObject(successful)

function validSuccessCounts(value: z.infer<typeof successPeriod>) {
  const { desktop, mobile, tablet, unknown } = value.devices
  return (
    value.successful === desktop + mobile + tablet + unknown &&
    value.distinct_users <= value.successful
  )
}

const organizationPeriod = successPeriod.refine(
  (value) => value.successful > 0 && validSuccessCounts(value),
)
const platformPeriod = z
  .strictObject({
    ...successful,
    attempts: count,
    failed: count,
    locked: count,
    unavailable: count,
    success_rate: z.number().min(0).max(1),
  })
  .refine(
    (value) =>
      value.attempts > 0 &&
      value.attempts === value.successful + value.failed + value.locked + value.unavailable &&
      Math.abs(value.success_rate - value.successful / value.attempts) <= 1e-9 &&
      validSuccessCounts(value),
  )

const fields = {
  range: dashboardRangeSchema,
  basis: z.literal('recorded_console_login_attempts'),
  coverage: z.literal('unknown'),
  observed_at: timestamp,
  window_start: timestamp,
  previous_start: timestamp,
}

export const dashboardLoginStatisticsSchema = z
  .strictObject({
    scope: z.literal('organization'),
    organization_id: z.string().min(1),
    ...fields,
    current: organizationPeriod.nullable(),
    previous: organizationPeriod.nullable(),
  })
  .refine((value) => Boolean(dashboardWindowBounds(value)))

export const platformDashboardLoginStatisticsSchema = z
  .strictObject({
    scope: z.literal('platform'),
    ...fields,
    current: platformPeriod.nullable(),
    previous: platformPeriod.nullable(),
  })
  .refine((value) => Boolean(dashboardWindowBounds(value)))

export type DashboardLoginStatistics = z.infer<typeof dashboardLoginStatisticsSchema>
export type PlatformDashboardLoginStatistics = z.infer<
  typeof platformDashboardLoginStatisticsSchema
>
