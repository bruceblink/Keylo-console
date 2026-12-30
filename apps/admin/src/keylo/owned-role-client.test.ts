import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const custom = {
  id: 'custom-role',
  name: '参数查看员',
  owner_organization_id: 'org',
  permissions: ['organization.parameters.read'],
  status: 'active',
  grantable: true,
  removable: true,
}
const shared = {
  id: 'keylo-console-org-member',
  name: 'organization_member',
  permissions: [],
  status: 'active',
  grantable: true,
  removable: true,
}
const binding = {
  member_id: 'member',
  role_ids: ['custom-role'],
  has_protected_roles: true,
  protected_roles: [{ ...custom, id: 'protected-role', grantable: false, removable: false }],
}
const pagination = { page: 1, page_size: 20, total: 2, total_pages: 1 }
const etag = `"${'a'.repeat(64)}"`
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
const response = (body: unknown) => Response.json(body, { headers: { ETag: etag } })

describe('组织自定义角色的响应范围', () => {
  it('读取本组织自定义和共享角色，并在成员角色读写中保留归属', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response({ items: [custom, shared], pagination }))
      .mockResolvedValueOnce(response(custom))
      .mockResolvedValueOnce(response(binding))
      .mockResolvedValueOnce(response(binding))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect((await client.listOrganizationRoles('org', {})).items).toEqual([custom, shared])
    expect(await client.getOrganizationRole('org', custom.id)).toEqual(custom)
    expect((await client.getMemberRoles('org', 'member')).data).toEqual(binding)
    expect(
      (
        await client.replaceMemberRoles(
          'org',
          'member',
          { role_ids: [custom.id] },
          etag,
          'operation-1234567890',
        )
      ).data,
    ).toEqual(binding)
  })

  it.each(['', ' ', 'org\nother', 'other', null])('拒绝无效或跨组织归属 %s', async (owner) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ ...custom, owner_organization_id: owner }))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationRole('org', custom.id)).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('拒绝带归属的内置角色', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ ...shared, owner_organization_id: 'org' }))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationRole('org', shared.id)).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('拒绝列表及成员角色读写响应中的跨组织角色', async () => {
    const foreign = { ...custom, owner_organization_id: 'other' }
    const foreignBinding = { ...binding, protected_roles: [foreign] }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(bootstrap))
      .mockResolvedValueOnce(response({ items: [shared, foreign], pagination }))
      .mockResolvedValueOnce(response(foreignBinding))
      .mockResolvedValueOnce(response(foreignBinding))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    await expect(client.listOrganizationRoles('org', {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getMemberRoles('org', 'member')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.replaceMemberRoles('org', 'member', { role_ids: [] }, etag, 'operation-1234567890'),
    ).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
