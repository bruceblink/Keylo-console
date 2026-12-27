import { z } from 'zod'

const displayName = z
  .string()
  .refine(
    (value) =>
      Array.from(value).length >= 1 &&
      Array.from(value).length <= 100 &&
      value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '') === value &&
      !/[\p{Cc}\p{Cs}]/u.test(value),
  )

export const profileSchema = z.strictObject({
  user_id: z.string().min(1),
  username: z.string().min(1),
  display_name: displayName.nullable(),
  email_verified: z.boolean(),
  totp_enabled: z.boolean(),
  passkey_enabled: z.boolean(),
  created_at: z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/),
})
export const profileUpdateSchema = z.strictObject({ display_name: displayName.nullable() })
export const profileResultSchema = z.strictObject({ user_id: z.string().min(1) })

export type PersonalProfile = z.infer<typeof profileSchema>
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>
