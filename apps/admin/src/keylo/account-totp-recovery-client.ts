import {
  accountTotpEnrollmentSchema,
  accountTotpVerifySchema,
  type AccountTotpVerify,
} from './account-totp-contracts'
import {
  accountTotpEnableSchema,
  accountTotpNotificationsSchema,
  accountTotpRecoveryCountSchema,
  accountTotpRecoveryCodesSchema,
  accountTotpRecoveryRequestSchema,
  accountTotpRebindSchema,
  accountTotpVerifiedSchema,
  type AccountTotpEnable,
  type AccountTotpRebind,
} from './account-totp-recovery-contracts'
import { inputValue } from './business-client-support'
import { ProfileClient } from './profile-client'

/** 所有恢复请求经统一客户端发送。密码和恢复码只用于本次请求。 */
export abstract class AccountTotpRecoveryClient extends ProfileClient {
  async getAccountTotpNotifications(signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/notifications',
        accountTotpNotificationsSchema,
        'GET',
        undefined,
        45000,
        [200],
        { signal },
      )
    ).data
  }
  async getAccountTotpRecoveryCount(signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/recovery-codes',
        accountTotpRecoveryCountSchema,
        'GET',
        undefined,
        45000,
        [200],
        { signal },
      )
    ).data
  }

  async regenerateAccountTotpRecoveryCodes(
    input: { password: string; code: string },
    signal?: AbortSignal,
  ) {
    return (
      await this.request(
        '/account/totp/recovery-codes',
        accountTotpRecoveryCodesSchema,
        'POST',
        inputValue(accountTotpRecoveryRequestSchema, input),
        45000,
        [200],
        { signal },
      )
    ).data
  }

  async enableAccountTotp(input: AccountTotpEnable, signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/verify',
        accountTotpVerifiedSchema,
        'POST',
        inputValue(accountTotpEnableSchema, input),
        45000,
        [200],
        { signal },
      )
    ).data
  }

  async startAccountTotpRebind(input: AccountTotpRebind, signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/rebind',
        accountTotpEnrollmentSchema,
        'POST',
        inputValue(accountTotpRebindSchema, input),
        45000,
        [200],
        { signal },
      )
    ).data
  }

  async confirmAccountTotpRebind(input: AccountTotpVerify, signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/rebind/confirm',
        accountTotpVerifiedSchema,
        'POST',
        inputValue(accountTotpVerifySchema, input),
        45000,
        [200],
        { signal },
      )
    ).data
  }
}
