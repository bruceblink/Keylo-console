import { z } from 'zod'

export const accountTotpStatusSchema = z.strictObject({
  enabled: z.boolean(),
  required: z.boolean(),
  available: z.boolean(),
})
export const accountTotpEnrollmentSchema = z
  .strictObject({
    enrollment_id: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    provisioning_uri: z
      .string()
      .max(1024)
      .refine((value) => {
        if (!URL.canParse(value)) {
          return false
        }
        const uri = new URL(value)
        return (
          uri.protocol === 'otpauth:' &&
          uri.hostname === 'totp' &&
          Boolean(uri.searchParams.get('secret'))
        )
      }),
    secret: z.string().min(1).max(256),
    expires_at: z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/),
  })
  .refine((value) => new URL(value.provisioning_uri).searchParams.get('secret') === value.secret)
export const accountTotpResultSchema = z.strictObject({ enabled: z.boolean() })
export const accountTotpPasswordSchema = z.strictObject({
  password: z
    .string()
    .min(1)
    .refine((value) => new TextEncoder().encode(value).length <= 72),
})
export const accountTotpVerifySchema = z.strictObject({
  enrollment_id: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code: z.string().regex(/^[0-9]{6}$/),
})
export const accountTotpDisableSchema = accountTotpPasswordSchema.extend({
  code: z.string().regex(/^[0-9]{6}$/),
})

export type AccountTotpStatus = z.infer<typeof accountTotpStatusSchema>
export type AccountTotpEnrollment = z.infer<typeof accountTotpEnrollmentSchema>
export type AccountTotpPassword = z.infer<typeof accountTotpPasswordSchema>
export type AccountTotpVerify = z.infer<typeof accountTotpVerifySchema>
export type AccountTotpDisable = z.infer<typeof accountTotpDisableSchema>
