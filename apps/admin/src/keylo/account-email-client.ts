import { z } from 'zod'

import {
  accountEmailId,
  accountEmailProofSchema,
  accountEmailRequestSchema,
  accountEmailSchema,
  type AccountEmailProof,
  type AccountEmailRequest,
} from './account-email-contracts'
import { inputValue } from './business-client-support'
import { DepartmentClient } from './department-client'

/** 本人邮箱由服务端会话确定。请求只接受当前账号的复验信息。 */
export abstract class AccountEmailClient extends DepartmentClient {
  async getAccountEmail(signal?: AbortSignal) {
    return (
      await this.request('/account/email', accountEmailSchema, 'GET', undefined, 45000, [200], {
        signal,
      })
    ).data
  }

  async requestAccountEmail(input: AccountEmailRequest, signal?: AbortSignal) {
    return (
      await this.request(
        '/account/email/requests',
        accountEmailSchema,
        'POST',
        inputValue(accountEmailRequestSchema, input),
        45000,
        [202],
        { signal },
      )
    ).data
  }

  async resendAccountEmail(id: string, input: AccountEmailProof, signal?: AbortSignal) {
    return (
      await this.request(
        `/account/email/requests/${accountEmailId(id)}/resend`,
        accountEmailSchema,
        'POST',
        inputValue(accountEmailProofSchema, input),
        45000,
        [202],
        { signal },
      )
    ).data
  }

  async cancelAccountEmail(id: string, signal?: AbortSignal) {
    await this.request(
      `/account/email/requests/${accountEmailId(id)}`,
      z.undefined(),
      'DELETE',
      undefined,
      45000,
      [204],
      { signal },
    )
  }
}
