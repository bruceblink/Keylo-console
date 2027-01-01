import {
  accountTotpDisableSchema,
  accountTotpEnrollmentSchema,
  accountTotpPasswordSchema,
  accountTotpResultSchema,
  accountTotpStatusSchema,
  accountTotpVerifySchema,
  type AccountTotpDisable,
  type AccountTotpPassword,
  type AccountTotpVerify,
} from './account-totp-contracts'
import { inputValue, requireValue, strongEtag, writeHeaders } from './business-client-support'
import { DepartmentClient } from './department-client'
import {
  profileResultSchema,
  profileSchema,
  profileUpdateSchema,
  type ProfileUpdate,
} from './profile-contracts'

/** 本人资料由会话确定，响应中的账号 ID 必须与当前会话一致。 */
export abstract class ProfileClient extends DepartmentClient {
  async getAccountTotp(signal?: AbortSignal) {
    return (
      await this.request('/account/totp', accountTotpStatusSchema, 'GET', undefined, 45000, [200], {
        signal,
      })
    ).data
  }

  async enrollAccountTotp(input: AccountTotpPassword, signal?: AbortSignal) {
    return (
      await this.request(
        '/account/totp/enroll',
        accountTotpEnrollmentSchema,
        'POST',
        inputValue(accountTotpPasswordSchema, input),
        45000,
        [200],
        { signal },
      )
    ).data
  }

  async verifyAccountTotp(input: AccountTotpVerify, signal?: AbortSignal) {
    const { data } = await this.request(
      '/account/totp/verify',
      accountTotpResultSchema,
      'POST',
      inputValue(accountTotpVerifySchema, input),
      45000,
      [200],
      { signal },
    )
    requireValue(data.enabled)
    return data
  }

  async disableAccountTotp(input: AccountTotpDisable, signal?: AbortSignal) {
    const { data } = await this.request(
      '/account/totp/disable',
      accountTotpResultSchema,
      'POST',
      inputValue(accountTotpDisableSchema, input),
      45000,
      [200],
      { signal },
    )
    requireValue(!data.enabled)
    return data
  }

  async getMyProfile(userId: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      '/account/profile',
      profileSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireValue(data.user_id === userId)
    return { data, etag: strongEtag(headers) }
  }

  async replaceMyProfile(
    userId: string,
    input: ProfileUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(profileUpdateSchema, input)
    const { data, headers } = await this.request(
      '/account/profile',
      profileResultSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    requireValue(data.user_id === userId)
    return { data, etag: strongEtag(headers) }
  }
}
