import { describe, expect, it } from 'vitest'

import { dereference, example, located, request, scenario, specification } from './openapi-pairing'
import type { RoleEditContext } from './role-create-contracts'

describe.skipIf(!specification)('组织角色编辑接口配对', () => {
  it('核对权限、版本和写入保护', () => {
    for (const id of ['getOrganizationRoleEditContext', 'replaceOrganizationRole']) {
      const { operation } = located(id)
      expect(operation['x-required-permission']).toBe('organization.roles.write')
      expect(operation).toMatchObject({
        'x-additional-required-permissions': [
          'organization.roles.read',
          'organization.members.read',
          'organization.members.roles.read',
          'organization.members.roles.write',
        ],
      })
      expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    const { operation } = located('replaceOrganizationRole')
    expect(operation.parameters?.map(dereference).map((p) => p.name)).toEqual([
      'Origin',
      'If-Match',
      'Idempotency-Key',
      'X-Step-Up-Proof',
    ])
    for (const status of ['409', '410', '412', '428']) {
      expect(operation.responses[status]).toBeDefined()
    }
  })

  it('按规格示例读取并提交角色', async () => {
    const read = located('getOrganizationRoleEditContext').operation
    const context = example(read.responses['200']!) as RoleEditContext
    const { id, owner_organization_id: org } = context.role
    if (!org) {
      throw new Error('角色示例缺少组织')
    }
    const etag = `"${'a'.repeat(64)}"`
    const operationId = 'operation-1234567890'
    const pathParams = { organization_id: org, role_id: id }
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'getOrganizationRoleEditContext',
        status: 200,
        pathParams,
        responseHeaders: { ETag: etag },
      },
      {
        id: 'replaceOrganizationRole',
        status: 200,
        pathParams,
        responseHeaders: { ETag: etag },
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
      },
    ])
    await client.bootstrap()
    await expect(client.getOrganizationRoleEditContext(org, id)).resolves.toEqual({
      data: context,
      etag,
    })
    const updated = example(located('replaceOrganizationRole').operation.responses['200']!)
    await expect(
      client.replaceOrganizationRole(
        org,
        id,
        request('replaceOrganizationRole'),
        etag,
        operationId,
      ),
    ).resolves.toEqual({ data: updated, etag })
    verifyCalls()
  })
})
