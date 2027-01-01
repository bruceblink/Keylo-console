import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const role = {
  id: 'role-1',
  name: 'organization_member',
  permissions: ['organization.members.read'],
  status: 'active',
  grantable: false,
  removable: false,
  restriction_reason: 'permission_denied',
}
const member = { id: 'principal-1', user_id: 'user-1', name: 'member', status: 'disabled' }
const page = {
  items: [member],
  pagination: { page: 2, page_size: 10, total: 11, total_pages: 2 },
}
const response = (data: unknown, status = 200) => Response.json(data, { status })

describe('组织角色详情与关联成员', () => {
  it('直接读取角色和分页成员并传递取消信号', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(role))
      .mockResolvedValueOnce(response(page))
    const client = new KeyloClient(fetcher)
    const signal = new AbortController().signal
    await expect(client.getOrganizationRole('org a', 'role-1', signal)).resolves.toEqual(role)
    await expect(
      client.listOrganizationRoleMembers('org a', 'role-1', { page: 2, page_size: 10 }, signal),
    ).resolves.toEqual(page)
    expect(fetcher.mock.calls[0][0]).toBe('/api/v1/organizations/org%20a/roles/role-1')
    expect(fetcher.mock.calls[1][0]).toBe(
      '/api/v1/organizations/org%20a/roles/role-1/members?page=2&page_size=10',
    )
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'GET', signal })
    expect(fetcher.mock.calls[1][1]).toMatchObject({ method: 'GET', signal })
  })

  it('拒绝其他角色、未知限制原因、权限和敏感字段', async () => {
    const fetcher = vi.fn<typeof fetch>()
    for (const invalid of [
      { ...role, id: 'role-2' },
      { ...role, restriction_reason: 'unknown' },
      { ...role, permissions: ['platform.accounts.read'] },
      { ...role, permissions: ['organization.members.read', 'organization.members.read'] },
      { ...role, secret: 'hidden' },
    ]) {
      fetcher.mockResolvedValueOnce(response(invalid))
    }
    const client = new KeyloClient(fetcher)
    await Promise.all(
      Array.from({ length: 5 }, () =>
        expect(client.getOrganizationRole('org', role.id)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
  })

  it('拒绝非法路径、分页和额外过滤条件且不发送请求', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    const paths = [
      ['..', 'role-1'],
      ['org', 'a/b'],
      ['org', 'a\u0000b'],
      ['org\nb', 'role-1'],
      ['org', ''],
    ]
    const invalidPaths = await Promise.allSettled(
      paths.flatMap(([org, id]) => [
        client.getOrganizationRole(org, id),
        client.listOrganizationRoleMembers(org, id, {}),
      ]),
    )
    for (const result of invalidPaths) {
      expect(result).toMatchObject({ status: 'rejected', reason: { code: 'invalid_path' } })
    }
    const invalidPages = await Promise.allSettled(
      [
        { page: 0 },
        { page_size: 101 },
        { page: 1, q: 'member\n' },
        { page: 1, extra: 'member' },
      ].map((params) => client.listOrganizationRoleMembers('org', role.id, params)),
    )
    for (const result of invalidPages) {
      expect(result).toMatchObject({ status: 'rejected', reason: { code: 'invalid_input' } })
    }
    const controller = new AbortController()
    controller.abort()
    await expect(
      client.listOrganizationRoleMembers('org', role.id, {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('保留服务端拒绝和资源不存在状态', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({ code: 'permission_denied', message: '', request_id: 'r' }, 403),
      )
      .mockResolvedValueOnce(response({ code: 'not_found', message: '', request_id: 'r' }, 404))
      .mockResolvedValueOnce(response({ ...page, items: [{ ...member, password: 'hidden' }] }))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationRole('org', role.id)).rejects.toMatchObject({ status: 403 })
    await expect(client.listOrganizationRoleMembers('org', role.id, {})).rejects.toMatchObject({
      status: 404,
    })
    await expect(client.listOrganizationRoleMembers('org', role.id, {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})
