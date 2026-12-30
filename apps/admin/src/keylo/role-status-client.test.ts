import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { roleSchema } from './contracts'

const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`
const operation = 'operation-1234567890'
const active = {
  id: 'role-1',
  name: '成员查看员',
  owner_organization_id: 'org',
  permissions: ['organization.members.read'],
  status: 'active',
  grantable: true,
  removable: true,
}
const disabled = {
  ...active,
  status: 'disabled',
  grantable: false,
  removable: false,
  restriction_reason: 'role_disabled',
}
const response = (body: unknown, version?: string) =>
  Response.json(body, { headers: version ? { ETag: version } : {} })
const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  public_url: null,
  mfa_setup_available: true,
  mfa_setup_required: false,
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'csrf',
}

describe('组织角色启停', () => {
  it('严格检查停用角色归属、限制和可管理状态', () => {
    expect(roleSchema.safeParse(disabled).success).toBe(true)
    for (const reason of ['permission_denied', 'delegation_scope']) {
      expect(roleSchema.safeParse({ ...disabled, restriction_reason: reason }).success).toBe(true)
    }
    for (const invalid of [
      { ...disabled, owner_organization_id: undefined },
      { ...disabled, grantable: true },
      { ...disabled, removable: true },
      { ...disabled, restriction_reason: undefined },
      { ...disabled, restriction_reason: 'role_not_managed' },
      { ...active, restriction_reason: 'role_disabled' },
    ]) {
      expect(roleSchema.safeParse(invalid).success).toBe(false)
    }
  })
  it('使用编辑版本、操作 ID 和验证证明停用角色并读取停用上下文', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(disabled, next))
      .mockResolvedValueOnce(
        response(
          { role: disabled, delegable_permissions: active.permissions, direct_member_count: 2 },
          next,
        ),
      )
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(
      client.replaceOrganizationRoleStatus('org', 'role-1', 'disabled', etag, operation, 'proof'),
    ).resolves.toEqual({ data: disabled, etag: next })
    const [url, options] = fetcher.mock.calls[1]!
    expect(url).toBe('/api/v1/organizations/org/roles/role-1/status')
    expect(options?.method).toBe('PUT')
    expect(Object.fromEntries(new Headers(options?.headers))).toMatchObject({
      'x-csrf-token': 'csrf',
      'if-match': etag,
      'idempotency-key': operation,
      'x-step-up-proof': 'proof',
    })
    expect(options?.body).toBe('{"status":"disabled"}')
    await expect(client.getOrganizationRoleEditContext('org', 'role-1')).resolves.toEqual({
      data: { role: disabled, delegable_permissions: active.permissions, direct_member_count: 2 },
      etag: next,
    })
  })

  it.each([
    { ...disabled, id: 'other' },
    { ...disabled, owner_organization_id: 'other' },
    active,
    { ...disabled, status: undefined },
  ])('拒绝与请求不匹配的状态响应 %j', async (body) => {
    const client = new KeyloClient(
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response(bootstrap))
        .mockResolvedValueOnce(response(body, next)),
    )
    await client.bootstrap()
    await expect(
      client.replaceOrganizationRoleStatus('org', 'role-1', 'disabled', etag, operation),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('拒绝弱版本和缺少响应版本', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(disabled))
    const client = new KeyloClient(fetcher)
    await expect(
      client.replaceOrganizationRoleStatus('org', 'role-1', 'disabled', 'W/"weak"', operation),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).not.toHaveBeenCalled()
    await client.bootstrap()
    await expect(
      client.replaceOrganizationRoleStatus('org', 'role-1', 'disabled', etag, operation),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
