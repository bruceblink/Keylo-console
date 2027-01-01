import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { paginationSchema } from './contracts'
import { directoryPageSchema } from './directory-query'

export const workloadIdentityStatusSchema = z.enum(['active', 'revoked', 'disabled'])
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

export const platformWorkloadIdentityIdSchema = z.string().refine((value) => {
  const bytes = new TextEncoder().encode(value).length
  return !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 255
})

export const platformWorkloadIdentitySchema = z.strictObject({
  id: platformWorkloadIdentityIdSchema,
  principal_id: z.string().min(1),
  principal_type: z.enum(['device', 'service']),
  trust_domain: z.string().min(1),
  workload_path: z.string().min(1),
  status: workloadIdentityStatusSchema,
  not_before: timestamp,
  not_after: timestamp,
})

export const platformWorkloadIdentityStatusUpdateSchema = z.strictObject({
  status: z.enum(['disabled', 'revoked']),
  reason: z
    .string()
    .transform((value) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, ''))
    .refine((value) => {
      const bytes = new TextEncoder().encode(value).length
      return !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 2048
    })
    .optional(),
})

export const platformWorkloadIdentityPageSchema = z.strictObject({
  items: z.array(platformWorkloadIdentitySchema),
  pagination: paginationSchema,
})
export const platformWorkloadIdentityParamsSchema = directoryPageSchema.extend({
  status: workloadIdentityStatusSchema.optional(),
})
export type WorkloadIdentityStatus = z.infer<typeof workloadIdentityStatusSchema>
export type PlatformWorkloadIdentity = z.infer<typeof platformWorkloadIdentitySchema>
export type PlatformWorkloadIdentityStatusUpdate = z.infer<
  typeof platformWorkloadIdentityStatusUpdateSchema
>
export type PlatformWorkloadIdentityParams = z.infer<typeof platformWorkloadIdentityParamsSchema>
