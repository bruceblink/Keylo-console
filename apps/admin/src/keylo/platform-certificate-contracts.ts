import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { pageParamsSchema, paginationSchema } from './contracts'

export const certificateStatusSchema = z.enum(['issued', 'revoked', 'expired', 'superseded'])
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

export const platformCertificateIdSchema = z.string().refine((value) => {
  const bytes = new TextEncoder().encode(value).length
  return !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 255
})

export const platformCertificateSchema = z.strictObject({
  id: platformCertificateIdSchema,
  serial_number: z.string().min(1),
  subject: z.string(),
  trust_domain: z.string().min(1),
  status: certificateStatusSchema,
  not_before: timestamp,
  not_after: timestamp,
})

export const platformCertificateRevocationSchema = z.strictObject({
  reason: z
    .string()
    .transform((value) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, ''))
    .refine((value) => {
      const bytes = new TextEncoder().encode(value).length
      return !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value) && bytes >= 1 && bytes <= 2048
    }),
})

export const platformCertificatePageSchema = z.strictObject({
  items: z.array(platformCertificateSchema),
  pagination: paginationSchema,
})
export const platformCertificateParamsSchema = pageParamsSchema.extend({
  status: certificateStatusSchema.optional(),
})
export type CertificateStatus = z.infer<typeof certificateStatusSchema>
export type PlatformCertificate = z.infer<typeof platformCertificateSchema>
export type PlatformCertificateRevocation = z.infer<typeof platformCertificateRevocationSchema>
export type PlatformCertificateParams = z.infer<typeof platformCertificateParamsSchema>
