import { inputValue, localError, strongEtag, writeHeaders } from './business-client-support'
import { OrganizationApplicationClient } from './organization-application-client'
import {
  lifetimeSchema,
  sessionPolicyInputSchema,
  sessionPolicySchema,
  type SessionPolicyInput,
} from './session-security-contracts'

/** 会话活动和策略使用统一的 Cookie、CSRF 与错误处理。 */
export abstract class SessionSecurityClient extends OrganizationApplicationClient {
  async sessionActivity(sessionId?: string) {
    const { data } = await this.request(
      '/session/activity',
      lifetimeSchema,
      'POST',
      {},
      45000,
      [200],
      {
        headers: sessionHeaders(sessionId),
      },
    )
    return data
  }

  async sessionPolicy(signal?: AbortSignal) {
    const { data, headers } = await this.request(
      '/platform/session-policy',
      sessionPolicySchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return { data, etag: strongEtag(headers) }
  }

  async updateSessionPolicy(
    input: SessionPolicyInput,
    etag: string,
    operation: string,
    proof?: string,
    signal?: AbortSignal,
  ) {
    const body = inputValue(sessionPolicyInputSchema, input)
    const { data, headers } = await this.request(
      '/platform/session-policy',
      sessionPolicySchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag), signal },
    )
    return { data, etag: strongEtag(headers) }
  }
}

export function sessionHeaders(sessionId?: string): Record<string, string> {
  if (sessionId !== undefined && !/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) {
    throw localError('invalid_input')
  }
  return sessionId ? { 'X-Session-ID': sessionId } : {}
}
