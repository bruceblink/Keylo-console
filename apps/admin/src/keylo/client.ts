import { z } from 'zod'

import { installationRecoveryResultSchema } from './account-totp-recovery-contracts'
import { readAttachment } from './attachment'
import {
  KeyloError,
  inputValue,
  localError,
  operationKey,
  organizationPath,
  queryString,
  requireValue,
  segment,
  strongEtag,
} from './business-client-support'
import {
  invitationHistoryPageSchema,
  invitationHistoryParamsSchema,
  type InvitationHistoryParams,
} from './invitation-history-contracts'
export { KeyloError } from './business-client-support'

import {
  acceptedInvitationSchema,
  auditPageSchema,
  bootstrapSchema,
  errorSchema,
  invitationSchema,
  memberPageSchema,
  memberRolesSchema,
  memberSchema,
  operationSchema,
  pendingSchema,
  proofSchema,
  rolePageSchema,
  roleSchema,
  selectedSessionSchema,
  sessionSchema,
  type AcceptInvitationRequest,
  type AuditParams,
  type InstallationRequest,
  type InvitationRequest,
  type LoginRequest,
  type ReplaceRolesRequest,
  type Role,
} from './contracts'
import { directoryQuery, type DirectoryMember } from './directory-query'
import {
  applicationParamsSchema,
  organizationApplicationPageSchema,
  type ApplicationParams,
} from './organization-application-contracts'
import { sessionHeaders, SessionSecurityClient } from './session-security-client'

function organizationRolePath(org: string, role: string) {
  if (/[\p{Cc}]/u.test(org) || /[\p{Cc}]/u.test(role)) {
    throw localError('invalid_path')
  }
  return `${organizationPath(org)}/roles/${segment(role)}`
}

/** 所有返回的角色都必须属于当前组织，或为服务端明确标记的共享角色。 */
function requireRoleOrganization(organization: string, roles: readonly Role[]) {
  requireValue(
    roles.every(
      (role) =>
        role.owner_organization_id === undefined || role.owner_organization_id === organization,
    ),
  )
}

/** 同源请求只使用内存中的防伪令牌；会话 Cookie 由浏览器管理。 */
export class KeyloClient extends SessionSecurityClient {
  private csrf: string | undefined

  constructor(private readonly fetcher: typeof fetch = (...args) => fetch(...args)) {
    super()
  }

  clear() {
    this.csrf = undefined
  }

  protected override async request<T>(
    path: string,
    schema: z.ZodType<T>,
    method = 'GET',
    body?: unknown,
    timeout = 45000,
    statuses: readonly number[] = [200],
    options: { headers?: Record<string, string>; signal?: AbortSignal } = {},
  ): Promise<{ status: number; data: T; headers: Headers }> {
    return this.send(
      path,
      method,
      body,
      timeout,
      statuses,
      options,
      'application/json',
      async (response) => {
        const parsed = schema.safeParse(
          response.status === 204 ? undefined : await response.json().catch(() => null),
        )
        if (!parsed.success) {
          throw localError('invalid_response')
        }
        return parsed.data
      },
    )
  }

  protected override async download(path: string, signal?: AbortSignal) {
    const { data } = await this.send(
      path,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
      'application/octet-stream',
      readAttachment,
    )
    return data
  }

  private async send<T>(
    path: string,
    method: string,
    body: unknown,
    timeout: number,
    statuses: readonly number[],
    options: { headers?: Record<string, string>; signal?: AbortSignal },
    accept: string,
    parse: (response: Response) => Promise<T>,
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers = new Headers({ Accept: accept })
    for (const [key, value] of Object.entries(options.headers ?? {})) {
      headers.set(key, value)
    }
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json')
    }
    if (method !== 'GET') {
      if (!this.csrf) {
        throw localError('missing_csrf')
      }
      headers.set('X-CSRF-Token', this.csrf)
    }
    const controller = new AbortController()
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.throwIfAborted()
    options.signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
      let response: Response
      try {
        response = await this.fetcher(`/api/v1${path}`, {
          method,
          headers,
          credentials: 'same-origin',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          signal: controller.signal,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
      } catch {
        options.signal?.throwIfAborted()
        throw localError(controller.signal.aborted ? 'timeout' : 'network_error')
      }
      if (!response.ok) {
        const payload = errorSchema.safeParse(await response.json().catch(() => null))
        options.signal?.throwIfAborted()
        const seconds = response.headers.get('Retry-After')
        const retryAfter = seconds && /^\d+$/.test(seconds) ? Number(seconds) : undefined
        const headerId = response.headers.get('x-request-id') ?? ''
        throw new KeyloError(
          response.status,
          payload.success
            ? payload.data
            : {
                code: 'invalid_response',
                message: '',
                request_id: /^[a-zA-Z0-9_-]{1,128}$/.test(headerId) ? headerId : '',
              },
          retryAfter,
        )
      }
      if (!statuses.includes(response.status)) {
        throw localError('invalid_response')
      }
      try {
        const data = await parse(response)
        options.signal?.throwIfAborted()
        if (controller.signal.aborted) {
          throw localError('timeout')
        }
        return { status: response.status, data, headers: response.headers }
      } catch (error) {
        options.signal?.throwIfAborted()
        if (controller.signal.aborted) {
          throw localError('timeout')
        }
        if (error instanceof KeyloError) {
          throw error
        }
        throw localError('invalid_response')
      }
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', abort)
    }
  }

  async bootstrap(signal?: AbortSignal) {
    const { data } = await this.request(
      '/bootstrap',
      bootstrapSchema,
      'GET',
      undefined,
      45000,
      [200],
      {
        signal,
      },
    )
    this.csrf = data.csrf_token
    return data
  }

  getBootstrap() {
    return this.bootstrap()
  }

  async install(input: InstallationRequest) {
    const { data } = await this.request(
      '/installation',
      installationRecoveryResultSchema,
      'POST',
      input,
      60000,
      [201],
    )
    return data
  }

  async login(input: LoginRequest) {
    const { status, data } = await this.request(
      '/session',
      z.union([sessionSchema, pendingSchema]),
      'POST',
      input,
      45000,
      [200, 202],
    )
    if (status === 202) {
      if (!('verification_id' in data)) {
        throw localError('invalid_response')
      }
      return { kind: 'verification' as const, ...data }
    }
    if (!('user' in data)) {
      throw localError('invalid_response')
    }
    this.csrf = data.csrf_token
    return { kind: 'session' as const, session: data }
  }

  async verifyLogin(verification_id: string, code: string) {
    const { data } = await this.request('/session/verification', sessionSchema, 'POST', {
      verification_id,
      code,
    })
    this.csrf = data.csrf_token
    return data
  }

  async session() {
    const { data } = await this.request('/session', sessionSchema)
    this.csrf = data.csrf_token
    return data
  }

  getSession() {
    return this.session()
  }

  async selectOrganization(organization_id: string) {
    const { data } = await this.request('/session/organization', selectedSessionSchema, 'PUT', {
      organization_id,
    })
    this.csrf = data.csrf_token
    return data
  }

  async stepUp(verification_id: string, code: string) {
    const { data } = await this.request('/session/step-up', proofSchema, 'POST', {
      verification_id,
      code,
    })
    return data.proof
  }

  verifyStepUp(verification_id: string, code: string) {
    return this.stepUp(verification_id, code)
  }

  async logout(sessionId?: string) {
    await this.request('/session', z.undefined(), 'DELETE', undefined, 45000, [204], {
      headers: sessionHeaders(sessionId),
    })
    this.clear()
  }

  async listOrganizationMembers(org: string, params: DirectoryMember, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/members${directoryQuery(params, 'member')}`,
      memberPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async listOrganizationApplications(org: string, params: ApplicationParams, signal?: AbortSignal) {
    if (/[\p{Cc}]/u.test(org)) {
      throw localError('invalid_path')
    }
    const input = inputValue(applicationParamsSchema, params)
    const query = new URLSearchParams()
    for (const key of ['q', 'status', 'page', 'page_size'] as const) {
      const value = input[key]
      if (value !== undefined) {
        query.set(key, String(value))
      }
    }
    const { data } = await this.request(
      `${organizationPath(org)}/applications${query.size ? `?${query}` : ''}`,
      organizationApplicationPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getOrganizationMember(org: string, member: string, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/members/${segment(member)}`,
      memberSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== member) {
      throw localError('invalid_response')
    }
    return data
  }

  async listOrganizationRoles(org: string, params: DirectoryMember, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/roles${directoryQuery(params, 'member')}`,
      rolePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireRoleOrganization(org, data.items)
    return data
  }

  async getOrganizationRole(org: string, role: string, signal?: AbortSignal) {
    const { data } = await this.request(
      organizationRolePath(org, role),
      roleSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== role) {
      throw localError('invalid_response')
    }
    requireRoleOrganization(org, [data])
    return data
  }

  async listOrganizationRoleMembers(
    org: string,
    role: string,
    params: DirectoryMember,
    signal?: AbortSignal,
  ) {
    const path = organizationRolePath(org, role)
    const { data } = await this.request(
      `${path}/members${directoryQuery(params, 'member')}`,
      memberPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getMemberRoles(org: string, member: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      `${organizationPath(org)}/members/${segment(member)}/roles`,
      memberRolesSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.member_id !== member) {
      throw localError('invalid_response')
    }
    requireRoleOrganization(org, data.protected_roles)
    return { data, etag: strongEtag(headers) }
  }

  async replaceMemberRoles(
    org: string,
    member: string,
    input: ReplaceRolesRequest,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!/^"[0-9a-f]{64}"$/.test(etag)) {
      throw localError('invalid_etag')
    }
    const { data, headers } = await this.request(
      `${organizationPath(org)}/members/${segment(member)}/roles`,
      memberRolesSchema,
      'PUT',
      input,
      45000,
      [200],
      {
        headers: {
          'If-Match': etag,
          'Idempotency-Key': operationKey(operationId),
          ...(proof ? { 'X-Step-Up-Proof': proof } : {}),
        },
      },
    )
    if (data.member_id !== member) {
      throw localError('invalid_response')
    }
    requireRoleOrganization(org, data.protected_roles)
    return { data, etag: strongEtag(headers) }
  }

  async listOrganizationInvitations(
    org: string,
    params: InvitationHistoryParams,
    signal?: AbortSignal,
  ) {
    const input = inputValue(invitationHistoryParamsSchema, params)
    const query = new URLSearchParams()
    for (const key of ['page', 'page_size', 'q', 'status'] as const) {
      if (input[key] !== undefined) {
        query.set(key, String(input[key]))
      }
    }
    const { data } = await this.request(
      `${organizationPath(org)}/invitations${query.size ? `?${query}` : ''}`,
      invitationHistoryPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async inviteMember(org: string, input: InvitationRequest, operationId: string, proof?: string) {
    const { data } = await this.request(
      `${organizationPath(org)}/invitations`,
      invitationSchema,
      'POST',
      input,
      45000,
      [201],
      {
        headers: {
          'Idempotency-Key': operationKey(operationId),
          ...(proof ? { 'X-Step-Up-Proof': proof } : {}),
        },
      },
    )
    return data
  }

  async acceptInvitation(input: AcceptInvitationRequest) {
    const { data } = await this.request(
      '/invitations/accept',
      acceptedInvitationSchema,
      'POST',
      input,
      45000,
      [201],
    )
    return data
  }

  async getOperation(operationId: string, signal?: AbortSignal) {
    const { data } = await this.request(
      `/operations/${segment(operationKey(operationId))}`,
      operationSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.operation_id !== operationId) {
      throw localError('invalid_response')
    }
    return data
  }

  async listOrganizationAuditEvents(org: string, params: AuditParams, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/audit-events${queryString(params)}`,
      auditPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (
      data.items.some(
        (event) =>
          event.organization_id !== org ||
          [
            'identity_source.enable',
            'identity_source.disable',
            'certificate.revoke',
            'certificate.renewal_recover',
            'trust_domain.disable',
            'certificate_profile.activate',
            'workload_identity.disable',
            'workload_identity.revoke',
            'workload_identity.create',
          ].includes(event.action),
      )
    ) {
      throw localError('invalid_response')
    }
    return data
  }
}

/** 只对服务明确说明尚未执行的原写入复验一次；取消或失败不会重放。 */
export async function withStepUp<T>(
  write: (proof?: string) => Promise<T>,
  verify: (id: string) => Promise<string>,
): Promise<T> {
  try {
    return await write(undefined)
  } catch (error) {
    if (
      !(error instanceof KeyloError) ||
      error.status !== 428 ||
      error.code !== 'step_up_required' ||
      !error.verification_id
    ) {
      throw error
    }
    const proof = await verify(error.verification_id)
    return write(proof)
  }
}

export const keyloClient = new KeyloClient()
