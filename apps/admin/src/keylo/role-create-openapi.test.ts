import { describe, expect, it } from 'vitest'

import { organizationPermissionSchema } from './contracts'
import {
  dereference,
  example,
  located,
  request,
  scenario,
  spec,
  specification,
} from './openapi-pairing'

describe.skipIf(!specification)('组织角色创建接口配对', () => {
  it('核对权限目录、写入保护和会话权限', () => {
    const schemas = spec().components.schemas
    expect(schemas.OrganizationPermission!.enum).toEqual(
      [...organizationPermissionSchema.options].sort(),
    )
    expect(schemas.DelegableOrganizationPermission!.enum).toEqual(
      organizationPermissionSchema.options
        .filter(
          (permission) =>
            permission !== 'organization.roles.create' &&
            permission !== 'organization.roles.write' &&
            permission !== 'organization.members.roles.write',
        )
        .sort(),
    )
    for (const id of ['listOrganizationRolePermissions', 'createOrganizationRole']) {
      const { operation } = located(id)
      expect(operation['x-required-permission']).toBe('organization.roles.create')
      expect(operation).toMatchObject({
        'x-additional-required-permissions': ['organization.roles.read'],
      })
    }
    const { operation } = located('createOrganizationRole')
    const headers = operation.parameters?.map(dereference) ?? []
    expect(headers.map((header) => header.name)).toEqual([
      'Origin',
      'Idempotency-Key',
      'X-Step-Up-Proof',
    ])
    const conflict = dereference(operation.responses['409']!)
    expect(conflict.content?.['application/json']?.examples?.nameConflict!.value).toMatchObject({
      code: 'role_name_conflict',
    })
  })

  it('按配对示例读取目录并创建未绑定的组织角色', async () => {
    const org = 'org-1'
    const operationId = 'operation-1234567890'
    const proof = 'proof'
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'listOrganizationRolePermissions', status: 200, pathParams: { organization_id: org } },
      {
        id: 'createOrganizationRole',
        status: 201,
        pathParams: { organization_id: org },
        headers: { 'Idempotency-Key': operationId, 'X-Step-Up-Proof': proof },
      },
    ])
    await client.bootstrap()
    await expect(client.listOrganizationRolePermissions(org)).resolves.toEqual(
      example(located('listOrganizationRolePermissions').operation.responses['200']!),
    )
    await expect(
      client.createOrganizationRole(org, request('createOrganizationRole'), operationId, proof),
    ).resolves.toEqual(example(located('createOrganizationRole').operation.responses['201']!))
    verifyCalls()
  })
})
