import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { pageParamsSchema, paginationSchema } from './contracts'

export const workloadIdentityStatusSchema = z.enum(['active', 'revoked', 'disabled'])
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

const workloadIdentity = z.strictObject({
  id: z.string().min(1),
  principal_id: z.string().min(1),
  principal_type: z.enum(['device', 'service']),
  trust_domain: z.string().min(1),
  workload_path: z.string().min(1),
  status: workloadIdentityStatusSchema,
  not_before: timestamp,
  not_after: timestamp,
})

export const platformWorkloadIdentityPageSchema = z.strictObject({
  items: z.array(workloadIdentity),
  pagination: paginationSchema,
})
export const platformWorkloadIdentityParamsSchema = pageParamsSchema.extend({
  status: workloadIdentityStatusSchema.optional(),
})
export type WorkloadIdentityStatus = z.infer<typeof workloadIdentityStatusSchema>
export type PlatformWorkloadIdentity = z.infer<typeof workloadIdentity>
export type PlatformWorkloadIdentityParams = z.infer<typeof platformWorkloadIdentityParamsSchema>
