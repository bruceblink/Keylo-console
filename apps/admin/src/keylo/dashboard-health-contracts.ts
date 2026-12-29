import { z } from 'zod'

import { utcMicros } from './announcement-logic'

const count = z.number().int().min(0)
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

const memberHealth = z
  .strictObject({
    active: count,
    total: count,
    activation_rate: z.number().min(0).max(1).nullable(),
  })
  .refine((value) => {
    if (value.active > value.total) {
      return false
    }
    if (value.total === 0) {
      return value.activation_rate === null
    }
    return (
      value.activation_rate !== null &&
      Math.abs(value.activation_rate - value.active / value.total) <= 1e-9
    )
  })

const fields = {
  observed_at: timestamp,
  notification_reach: z.union([
    z.literal('unavailable'),
    z.strictObject({
      basis: z.literal('inbox_recipient_records'),
      window_start: timestamp,
      recorded_publications: count,
      recipient_records: count,
    }),
  ]),
  webhook_delivery: z.literal('unavailable'),
}

export const dashboardHealthSchema = z.strictObject({
  scope: z.literal('organization'),
  organization_id: z.string().min(1),
  members: memberHealth,
  ...fields,
})

export const platformDashboardHealthSchema = z.strictObject({
  scope: z.literal('platform'),
  database: z.literal('ready'),
  cache: z.enum(['ready', 'not_ready', 'disabled']),
  ...fields,
})

export type DashboardHealth = z.infer<typeof dashboardHealthSchema>
export type PlatformDashboardHealth = z.infer<typeof platformDashboardHealthSchema>
