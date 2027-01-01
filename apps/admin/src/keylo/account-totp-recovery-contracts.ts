import { z } from 'zod'

import { accountTotpDisableSchema, accountTotpVerifySchema } from './account-totp-contracts'
import { installationResultSchema } from './contracts'

// 恢复码只在启用、换绑或补领的成功响应中出现。
export const recoveryCodeListSchema = z
  .array(z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}$/))
  .length(10)
  .refine((codes) => new Set(codes).size === codes.length)

export const accountTotpVerifiedSchema = z.strictObject({
  enabled: z.literal(true),
  recovery_codes: recoveryCodeListSchema,
})
export const accountTotpRecoveryCodesSchema = z.strictObject({
  recovery_codes: recoveryCodeListSchema,
})
export const accountTotpRecoveryCountSchema = z.strictObject({
  remaining: z.number().int().min(0).max(10),
})
export const accountTotpNotificationsSchema = z.strictObject({
  events: z
    .array(
      z.strictObject({
        type: z.enum(['totp_enabled', 'totp_disabled', 'totp_rebound', 'recovery_codes_replaced']),
        created_at: z.iso.datetime({ offset: true }),
      }),
    )
    .max(20),
})
export const accountTotpEnableSchema = accountTotpVerifySchema.extend({
  recovery_codes: z.literal(true),
})
export const accountTotpRecoveryRequestSchema = accountTotpDisableSchema

const rebindIdentity = {
  username: z
    .string()
    .min(1)
    .refine((value) => new TextEncoder().encode(value).length <= 255),
  password: accountTotpDisableSchema.shape.password,
}
const recoveryCode = z
  .string()
  .max(64)
  .refine((value) => {
    const compact = value.replaceAll('-', '')
    return compact.length === 32 && /^[0-9a-fA-F]+$/.test(compact) && /^[0-9a-fA-F-]+$/.test(value)
  })

export const accountTotpRebindSchema = z.union([
  z.strictObject({ ...rebindIdentity, code: z.string().regex(/^[0-9]{6}$/) }),
  z.strictObject({ ...rebindIdentity, recovery_code: recoveryCode }),
])

// 无 TOTP 的旧安装响应没有恢复码。启用 TOTP 时调用方须另行检查字段存在。
export const installationRecoveryResultSchema = installationResultSchema.extend({
  recovery_codes: recoveryCodeListSchema.optional(),
})

export type AccountTotpRebind = z.infer<typeof accountTotpRebindSchema>
export type AccountTotpEnable = z.infer<typeof accountTotpEnableSchema>
