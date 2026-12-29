import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { pageParamsSchema, paginationSchema } from './contracts'

export const certificateStatusSchema = z.enum(['issued', 'revoked', 'expired', 'superseded'])
const timestamp = z.iso.datetime({ offset: true }).refine((value) => utcMicros(value) !== undefined)

const certificate = z.strictObject({
  id: z.string().min(1),
  serial_number: z.string().min(1),
  subject: z.string(),
  trust_domain: z.string().min(1),
  status: certificateStatusSchema,
  not_before: timestamp,
  not_after: timestamp,
})

export const platformCertificatePageSchema = z.strictObject({
  items: z.array(certificate),
  pagination: paginationSchema,
})
export const platformCertificateParamsSchema = pageParamsSchema.extend({
  status: certificateStatusSchema.optional(),
})
export type CertificateStatus = z.infer<typeof certificateStatusSchema>
export type PlatformCertificate = z.infer<typeof certificate>
export type PlatformCertificateParams = z.infer<typeof platformCertificateParamsSchema>
