import { describe, expect, it } from 'vitest'

import {
  accountTotpEnableSchema,
  accountTotpRebindSchema,
  accountTotpRecoveryCountSchema,
  accountTotpVerifiedSchema,
  installationRecoveryResultSchema,
} from './account-totp-recovery-contracts'

const codes = Array.from(
  { length: 10 },
  (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
)

describe('恢复码接口约定', () => {
  it('启用须声明可展示恢复码，响应必须包含完整且不重复的码组', () => {
    const input = { enrollment_id: 'a'.repeat(43), code: '012345' }
    expect(accountTotpEnableSchema.safeParse(input).success).toBe(false)
    expect(accountTotpEnableSchema.safeParse({ ...input, recovery_codes: true }).success).toBe(true)
    expect(accountTotpVerifiedSchema.safeParse({ enabled: true }).success).toBe(false)
    expect(
      accountTotpVerifiedSchema.safeParse({ enabled: true, recovery_codes: codes }).success,
    ).toBe(true)
    expect(
      accountTotpVerifiedSchema.safeParse({ enabled: true, recovery_codes: codes.slice(1) })
        .success,
    ).toBe(false)
    expect(
      accountTotpVerifiedSchema.safeParse({
        enabled: true,
        recovery_codes: codes.map(() => codes[0]),
      }).success,
    ).toBe(false)
  })

  it('换绑只接受一种证明，拒绝额外身份字段', () => {
    const identity = { username: 'test-user', password: 'test-password' }
    expect(accountTotpRebindSchema.safeParse({ ...identity, code: '012345' }).success).toBe(true)
    expect(
      accountTotpRebindSchema.safeParse({ ...identity, recovery_code: codes[0] }).success,
    ).toBe(true)
    expect(accountTotpRebindSchema.safeParse(identity).success).toBe(false)
    expect(
      accountTotpRebindSchema.safeParse({ ...identity, code: '012345', recovery_code: codes[0] })
        .success,
    ).toBe(false)
    expect(
      accountTotpRebindSchema.safeParse({ ...identity, code: '012345', user_id: 'other' }).success,
    ).toBe(false)
    expect(
      accountTotpRebindSchema.safeParse({ ...identity, recovery_code: 'invalid' }).success,
    ).toBe(false)
  })

  it('保留无验证器安装响应并限制数量响应', () => {
    const installed = { organization_id: null, administrator_id: 'user' }
    expect(installationRecoveryResultSchema.safeParse(installed).success).toBe(true)
    expect(
      installationRecoveryResultSchema.safeParse({ ...installed, recovery_codes: codes }).success,
    ).toBe(true)
    expect(accountTotpRecoveryCountSchema.safeParse({ remaining: 10 }).success).toBe(true)
    expect(accountTotpRecoveryCountSchema.safeParse({ remaining: 11 }).success).toBe(false)
    expect(
      accountTotpRecoveryCountSchema.safeParse({ remaining: 1, recovery_codes: codes }).success,
    ).toBe(false)
  })
})
