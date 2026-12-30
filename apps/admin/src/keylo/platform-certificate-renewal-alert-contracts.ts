import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { pageParamsSchema, paginationSchema } from './contracts'
import { platformCertificateIdSchema } from './platform-certificate-contracts'

export const renewalAlertSeveritySchema = z.enum(['expired', 'expiring'])
export const renewalTaskStatusSchema = z.enum([
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
])
export const platformCertificateRenewalAlertSchema = z.strictObject({
  certificate_id: platformCertificateIdSchema,
  subject: z.string(),
  trust_domain: z.string().min(1),
  not_after: z.iso
    .datetime({ offset: true })
    .refine((value) => /(?:Z|\+00:00)$/.test(value) && utcMicros(value) !== undefined),
  severity: renewalAlertSeveritySchema,
  renewal_status: renewalTaskStatusSchema.nullable(),
  recovery_status: renewalTaskStatusSchema.nullable(),
})
export const platformCertificateRenewalAlertPageSchema = z.strictObject({
  items: z.array(platformCertificateRenewalAlertSchema),
  pagination: paginationSchema,
})
export const platformCertificateRenewalAlertParamsSchema = pageParamsSchema.extend({
  within_days: z.number().int().min(1).max(365).optional(),
  severity: renewalAlertSeveritySchema.optional(),
})

export const platformCertificateRenewalRecoverySchema = z.strictObject({
  certificate_id: platformCertificateIdSchema,
})
export const platformCertificateRenewalRecoveryQueuedSchema =
  platformCertificateRenewalRecoverySchema.extend({ status: z.literal('queued') })
export const platformCertificateRenewalRecoveryInputSchema = z.strictObject({})

export type RenewalAlertSeverity = z.infer<typeof renewalAlertSeveritySchema>
export type RenewalTaskStatus = z.infer<typeof renewalTaskStatusSchema>
export type PlatformCertificateRenewalAlert = z.infer<typeof platformCertificateRenewalAlertSchema>
export type PlatformCertificateRenewalAlertParams = z.infer<
  typeof platformCertificateRenewalAlertParamsSchema
>
