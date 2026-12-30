import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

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
const input = { name: '成员查看员', permissions: ['organization.members.read'] } as const
const role = {
  id: 'keylo-console-org-role-0195b4e2-0000-4000-8000-000000000001',
  name: input.name,
  owner_organization_id: 'org',
  permissions: [...input.permissions],
  status: 'active',
  grantable: true,
  removable: true,
}
const operationId = 'operation-1234567890'

describe('组织自定义角色创建接口', () => {
  it('读取当前组织可委派权限并使用原操作 ID、验证证明创建角色', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockResolvedValueOnce(Response.json({ permissions: input.permissions }))
      .mockResolvedValueOnce(Response.json(role, { status: 201 }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect(await client.listOrganizationRolePermissions('org')).toEqual({
      permissions: input.permissions,
    })
    expect(
      await client.createOrganizationRole(
        'org',
        { name: '  成员查看员  ', permissions: [...input.permissions] },
        operationId,
        'proof',
      ),
    ).toEqual(role)
    const [url, options] = fetcher.mock.calls[2]!
    expect(url).toBe('/api/v1/organizations/org/roles')
    expect(options?.method).toBe('POST')
    const headers = new Headers(options?.headers)
    expect(headers.get('X-CSRF-Token')).toBe('csrf')
    expect(headers.get('Idempotency-Key')).toBe(operationId)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    if (typeof options?.body !== 'string') {
      throw new Error('创建请求缺少 JSON 正文')
    }
    expect(JSON.parse(options.body)).toEqual(input)
  })

  it.each([
    { name: '', permissions: ['organization.members.read'] },
    { name: '普通成员', permissions: ['organization.members.read'] },
    { name: 'Bad\nName', permissions: ['organization.members.read'] },
    { name: 'Support', permissions: [] },
    { name: 'Support', permissions: ['organization.roles.create'] },
    { name: 'Support', permissions: ['organization.members.roles.write'] },
    { name: 'Support', permissions: ['organization.members.read', 'organization.members.read'] },
  ])('在发送前拒绝无效创建输入 %j', async (body) => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    await expect(
      client.createOrganizationRole('org', body as never, operationId),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    { ...role, owner_organization_id: 'other' },
    { ...role, owner_organization_id: undefined },
    { ...role, name: 'Other' },
    { ...role, permissions: ['organization.parameters.read'] },
  ])('拒绝不匹配的创建结果并保留结果未知语义', async (result) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockResolvedValueOnce(Response.json(result, { status: 201 }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(
      client.createOrganizationRole(
        'org',
        { name: input.name, permissions: [...input.permissions] },
        operationId,
      ),
    ).rejects.toMatchObject({ status: 0, code: 'invalid_response' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['organization.roles.create'],
    ['organization.members.roles.write'],
    ['platform.accounts.read'],
    ['organization.members.read', 'organization.members.read'],
  ])('拒绝不可委派或重复的目录权限 %j', async (...permissions) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ permissions }))
    const client = new KeyloClient(fetcher)
    await expect(client.listOrganizationRolePermissions('org')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})
