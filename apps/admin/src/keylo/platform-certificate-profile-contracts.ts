import { z } from 'zod'

import { pageParamsSchema, paginationSchema } from './contracts'

export const certificateProfileStatusSchema = z.enum(['draft', 'active', 'retired', 'revoked'])

const certificateProfile = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  trust_domain_id: z.string().min(1),
  trust_domain: z.string().min(1),
  version: z.string().regex(/^[1-9][0-9]*$/),
  profile_type: z.enum(['server', 'client', 'machine', 'intermediate']),
  status: certificateProfileStatusSchema,
})

export const platformCertificateProfileIdSchema = z.string().refine((value) => {
  const bytes = new TextEncoder().encode(value).length
  return !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 255
})
export const platformCertificateProfileDetailSchema = certificateProfile
  .extend({ activation_available: z.boolean() })
  .refine((profile) => !profile.activation_available || profile.status === 'draft')
export const platformCertificateProfileStatusUpdateSchema = z.strictObject({
  status: z.literal('active'),
})

export const platformCertificateProfilePageSchema = z.strictObject({
  items: z.array(certificateProfile),
  pagination: paginationSchema,
})
export const platformCertificateProfileParamsSchema = pageParamsSchema.extend({
  status: certificateProfileStatusSchema.optional(),
})
export type CertificateProfileStatus = z.infer<typeof certificateProfileStatusSchema>
export type PlatformCertificateProfile = z.infer<typeof certificateProfile>
export type PlatformCertificateProfileDetail = z.infer<
  typeof platformCertificateProfileDetailSchema
>
export type PlatformCertificateProfileStatusUpdate = z.infer<
  typeof platformCertificateProfileStatusUpdateSchema
>
export type PlatformCertificateProfileParams = z.infer<
  typeof platformCertificateProfileParamsSchema
>
