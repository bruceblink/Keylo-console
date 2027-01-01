import { z } from 'zod'

import { paginationSchema } from './contracts'
import { directoryPageSchema } from './directory-query'
import { platformTrustDomainIdSchema } from './platform-trust-domain-contracts'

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
export const createPlatformCertificateProfileSchema = z.strictObject({
  trust_domain_id: platformTrustDomainIdSchema,
  name: z
    .string()
    .refine((name) => !/[\p{Cc}\uD800-\uDFFF]/u.test(name))
    .transform((name) => name.trim())
    .refine(
      (name) =>
        !/[\p{Cc}\uD800-\uDFFF]/u.test(name) &&
        new TextEncoder().encode(name).length >= 1 &&
        new TextEncoder().encode(name).length <= 255,
    ),
  version: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .refine(
      (value) => value.length < 19 || (value.length === 19 && value <= '9223372036854775807'),
    ),
  profile_type: certificateProfile.shape.profile_type,
})

export const platformCertificateProfilePageSchema = z.strictObject({
  items: z.array(certificateProfile),
  pagination: paginationSchema,
})
export const platformCertificateProfileParamsSchema = directoryPageSchema.extend({
  status: certificateProfileStatusSchema.optional(),
})
export type CreatePlatformCertificateProfile = z.input<
  typeof createPlatformCertificateProfileSchema
>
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
