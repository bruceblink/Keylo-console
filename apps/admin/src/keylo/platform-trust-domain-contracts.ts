import { z } from 'zod'

import { pageParamsSchema, paginationSchema } from './contracts'

export const trustDomainStatusSchema = z.enum(['active', 'disabled', 'retired'])

export const platformTrustDomainIdSchema = z.string().refine((value) => {
  const bytes = new TextEncoder().encode(value).length
  return !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 255
})
export const platformTrustDomainSchema = z.strictObject({
  id: platformTrustDomainIdSchema,
  name: z.string().min(1),
  status: trustDomainStatusSchema,
})
export const platformTrustDomainStatusUpdateSchema = z.strictObject({
  status: z.literal('disabled'),
})

export const platformTrustDomainPageSchema = z.strictObject({
  items: z.array(platformTrustDomainSchema),
  pagination: paginationSchema,
})
export const platformTrustDomainParamsSchema = pageParamsSchema.extend({
  status: trustDomainStatusSchema.optional(),
})
export type TrustDomainStatus = z.infer<typeof trustDomainStatusSchema>
export type PlatformTrustDomain = z.infer<typeof platformTrustDomainSchema>
export type PlatformTrustDomainStatusUpdate = z.infer<typeof platformTrustDomainStatusUpdateSchema>
export type PlatformTrustDomainParams = z.infer<typeof platformTrustDomainParamsSchema>
