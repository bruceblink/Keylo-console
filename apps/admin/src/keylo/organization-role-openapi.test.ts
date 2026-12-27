import { describe, expect, it } from 'vitest'

import { example, located, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('组织角色详情与关联成员规格', () => {
  it('核对路径、权限和分页约定', () => {
    const detail = located('getOrganizationRole')
    const members = located('listOrganizationRoleMembers')
    expect(detail).toMatchObject({
      path: '/organizations/{organization_id}/roles/{role_id}',
      method: 'get',
    })
    expect(members).toMatchObject({
      path: '/organizations/{organization_id}/roles/{role_id}/members',
      method: 'get',
    })
    for (const { operation } of [detail, members]) {
      expect(operation).toMatchObject({
        'x-access-scope': 'organization',
        'x-required-permission': 'organization.roles.read',
        security: [{ sessionCookie: [] }],
      })
    }
    expect(detail.operation.parameters).toBeUndefined()
    expect(members.operation).toMatchObject({
      'x-additional-required-permissions': [
        'organization.members.read',
        'organization.members.roles.read',
      ],
    })
    expect(members.operation.parameters?.map((p) => p.$ref)).toEqual([
      '#/components/parameters/Page',
      '#/components/parameters/PageSize',
    ])
    for (const { operation } of [detail, members]) {
      for (const status of ['200', '400', '401', '403', '404', '429', '503']) {
        expect(operation.responses[status]).toBeDefined()
      }
    }
  })

  it('按配对示例读取角色与分页成员并保留权限错误', async () => {
    const pathParams = { organization_id: 'org-1', role_id: 'keylo-console-org-member' }
    const { client, verifyCalls } = scenario([
      { id: 'getOrganizationRole', status: 200, pathParams },
      {
        id: 'listOrganizationRoleMembers',
        status: 200,
        pathParams,
        query: { page: '2', page_size: '10' },
      },
      { id: 'listOrganizationRoleMembers', status: 403, pathParams },
    ])
    await expect(client.getOrganizationRole('org-1', pathParams.role_id)).resolves.toEqual(
      example(located('getOrganizationRole').operation.responses['200']!),
    )
    await expect(
      client.listOrganizationRoleMembers('org-1', pathParams.role_id, { page: 2, page_size: 10 }),
    ).resolves.toEqual(example(located('listOrganizationRoleMembers').operation.responses['200']!))
    await expect(
      client.listOrganizationRoleMembers('org-1', pathParams.role_id, {}),
    ).rejects.toMatchObject({ status: 403 })
    verifyCalls()
  })
})
