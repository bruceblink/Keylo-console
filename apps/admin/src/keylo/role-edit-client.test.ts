import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`
const operationId = 'operation-1234567890'
const role = {
  id: 'role-1',
  name: '成员查看员',
  owner_organization_id: 'org',
  permissions: ['organization.members.read'],
  status: 'active',
  grantable: true,
  removable: true,
}
const context = {
  role,
  delegable_permissions: ['organization.members.read', 'organization.parameters.read'],
  direct_member_count: 2,
}
const response = (data: unknown, version?: string) =>
  Response.json(data, { headers: version === undefined ? {} : { ETag: version } })

describe('组织角色编辑接口', () => {
  it('读取编辑信息并携带版本、操作 ID 和验证证明更新角色', async () => {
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
    const updated = { ...role, name: '支持人员', permissions: ['organization.parameters.read'] }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response(context, etag))
      .mockResolvedValueOnce(response(updated, next))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    const signal = new AbortController().signal
    await expect(client.getOrganizationRoleEditContext('org', 'role-1', signal)).resolves.toEqual({
      data: context,
      etag,
    })
    await expect(
      client.replaceOrganizationRole(
        'org',
        'role-1',
        {
          name: '  支持人员  ',
          permissions: ['organization.parameters.read'],
        },
        etag,
        operationId,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    expect(fetcher.mock.calls[1]).toMatchObject([
      '/api/v1/organizations/org/roles/role-1/edit-context',
      { method: 'GET', signal },
    ])
    const [url, options] = fetcher.mock.calls[2]!
    expect(url).toBe('/api/v1/organizations/org/roles/role-1')
    expect(options?.method).toBe('PUT')
    expect(Object.fromEntries(new Headers(options?.headers))).toMatchObject({
      'x-csrf-token': 'csrf',
      'if-match': etag,
      'idempotency-key': operationId,
      'x-step-up-proof': 'proof',
    })
    if (typeof options?.body !== 'string') {
      throw new Error('更新请求缺少 JSON 正文')
    }
    expect(JSON.parse(options.body)).toEqual({
      name: updated.name,
      permissions: updated.permissions,
    })
  })
})

describe('组织角色编辑信息校验', () => {
  it.each([
    { ...context, role: { ...role, id: 'other' } },
    { ...context, role: { ...role, owner_organization_id: 'other' } },
    { ...context, role: { ...role, owner_organization_id: undefined } },
    { ...context, role: { ...role, grantable: false } },
    { ...context, direct_member_count: -1 },
    { ...context, delegable_permissions: ['organization.roles.write'] },
    { ...context, delegable_permissions: ['organization.parameters.read'] },
    {
      ...context,
      delegable_permissions: ['organization.members.read', 'organization.members.read'],
    },
    { ...context, extra: true },
  ])('拒绝错误范围和不完整的编辑信息 %j', async (data) => {
    const client = new KeyloClient(vi.fn<typeof fetch>().mockResolvedValue(response(data, etag)))
    await expect(client.getOrganizationRoleEditContext('org', 'role-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it.each([undefined, 'W/"weak"', '*'])('拒绝缺少或无效版本 %s', async (version) => {
    const client = new KeyloClient(
      vi.fn<typeof fetch>().mockResolvedValue(response(context, version)),
    )
    await expect(client.getOrganizationRoleEditContext('org', 'role-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})

describe('组织角色更新结果校验', () => {
  it.each([
    { ...role, id: 'other' },
    { ...role, owner_organization_id: 'other' },
    { ...role, name: '其他角色' },
    { ...role, permissions: ['organization.parameters.read'] },
  ])('拒绝不匹配的更新结果 %j', async (data) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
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
        }),
      )
      .mockResolvedValueOnce(response(data, next))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(
      client.replaceOrganizationRole(
        'org',
        'role-1',
        {
          name: role.name,
          permissions: ['organization.members.read'],
        },
        etag,
        operationId,
      ),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it.each(['', 'W/"weak"', '*'])('拒绝无效写入版本且不发送请求 %s', async (version) => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    await expect(
      client.replaceOrganizationRole(
        'org',
        'role-1',
        {
          name: role.name,
          permissions: ['organization.members.read'],
        },
        version,
        operationId,
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
