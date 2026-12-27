import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { dashboardRangeSchema, dashboardWindowBounds } from './dashboard-contracts'

const count = z.number().int().min(0)
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

const failureReasons = z.strictObject({
  source_changed: count,
  permission_denied: count,
  attempts_exhausted: count,
  invalid_import_file: count,
})

const counts = z
  .strictObject({
    total: count,
    queued: count,
    running: count,
    succeeded: count,
    failed: count,
    cancelled: count,
    success_rate: z.number().min(0).max(1).nullable(),
    failure_reasons: failureReasons,
  })
  .refine((value) => {
    const failureCount = Object.values(value.failure_reasons).reduce(
      (sum, failure) => sum + failure,
      0,
    )
    const terminal = value.succeeded + value.failed
    const rate = terminal === 0 ? null : value.succeeded / terminal
    return (
      value.total === value.queued + value.running + terminal + value.cancelled &&
      value.failed === failureCount &&
      (rate === null
        ? value.success_rate === null
        : value.success_rate !== null && Math.abs(value.success_rate - rate) <= 1e-9)
    )
  })

const period = z
  .strictObject({ import: counts, export: counts })
  .refine((value) => value.import.total + value.export.total > 0)

const fields = {
  scope: z.literal('organization'),
  range: dashboardRangeSchema,
  basis: z.literal('recorded_dictionary_jobs'),
  coverage: z.literal('unknown'),
  observed_at: timestamp,
  window_start: timestamp,
  previous_start: timestamp,
}

export const dashboardDictionaryJobHealthSchema = z
  .strictObject({
    ...fields,
    organization_id: z.string().min(1),
    current: period.nullable(),
    previous: period.nullable(),
  })
  .refine((value) => Boolean(dashboardWindowBounds(value)))

export type DashboardDictionaryJobHealth = z.infer<typeof dashboardDictionaryJobHealthSchema>
