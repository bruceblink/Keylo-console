import { z } from 'zod'

import { paginationSchema } from './contracts'
import { directoryPageSchema } from './directory-query'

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
export const createPlatformTrustDomainSchema = z.strictObject({
  name: z
    .string()
    .refine((name) => !/[\p{Cc}\uD800-\uDFFF]/u.test(name))
    .transform((name) => name.trim().replace(/[A-Z]/g, (c) => c.toLowerCase()))
    .refine(
      (name) =>
        name.length <= 253 &&
        name.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),
    ),
})

export const platformTrustDomainPageSchema = z.strictObject({
  items: z.array(platformTrustDomainSchema),
  pagination: paginationSchema,
})
export const platformTrustDomainParamsSchema = directoryPageSchema.extend({
  status: trustDomainStatusSchema.optional(),
})
export type CreatePlatformTrustDomain = z.input<typeof createPlatformTrustDomainSchema>
export type TrustDomainStatus = z.infer<typeof trustDomainStatusSchema>
export type PlatformTrustDomain = z.infer<typeof platformTrustDomainSchema>
export type PlatformTrustDomainStatusUpdate = z.infer<typeof platformTrustDomainStatusUpdateSchema>
export type PlatformTrustDomainParams = z.infer<typeof platformTrustDomainParamsSchema>
