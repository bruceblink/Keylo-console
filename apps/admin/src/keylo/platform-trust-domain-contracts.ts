import { z } from 'zod'

import { pageParamsSchema, paginationSchema } from './contracts'

export const trustDomainStatusSchema = z.enum(['active', 'disabled', 'retired'])

const trustDomain = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  status: trustDomainStatusSchema,
})

export const platformTrustDomainPageSchema = z.strictObject({
  items: z.array(trustDomain),
  pagination: paginationSchema,
})
export const platformTrustDomainParamsSchema = pageParamsSchema.extend({
  status: trustDomainStatusSchema.optional(),
})
export type TrustDomainStatus = z.infer<typeof trustDomainStatusSchema>
export type PlatformTrustDomain = z.infer<typeof trustDomain>
export type PlatformTrustDomainParams = z.infer<typeof platformTrustDomainParamsSchema>
