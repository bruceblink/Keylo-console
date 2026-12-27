import { describe, expect, it } from 'vitest'

import type { Role } from './contracts'
import { dereference, example, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('组织角色启停接口配对', () => {
  it('核对启停权限、请求头与版本响应', () => {
    const { operation } = located('replaceOrganizationRoleStatus')
    expect(operation).toMatchObject({
      'x-required-permission': 'organization.roles.write',
      'x-additional-required-permissions': [
        'organization.roles.read',
        'organization.members.read',
        'organization.members.roles.read',
        'organization.members.roles.write',
      ],
    })
    expect(operation.parameters?.map(dereference).map((p) => p.name)).toEqual([
      'Origin',
      'If-Match',
      'Idempotency-Key',
      'X-Step-Up-Proof',
    ])
    expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({ required: true })
    for (const code of ['409', '410', '412', '428']) {
      expect(operation.responses[code]).toBeDefined()
    }
  })

  it('按规格路径提交停用并核对角色状态', async () => {
    const { operation } = located('replaceOrganizationRoleStatus')
    const role = example(operation.responses['200']!) as Role
    if (!role.owner_organization_id) {
      throw new Error('角色示例缺少组织')
    }
    const disabled = {
      ...role,
      status: 'disabled',
      grantable: false,
      removable: false,
      restriction_reason: 'role_disabled',
    }
    const etag = `"${'a'.repeat(64)}"`
    const operationId = 'operation-1234567890'
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'replaceOrganizationRoleStatus',
        status: 200,
        pathParams: { organization_id: role.owner_organization_id, role_id: role.id },
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
        responseHeaders: { ETag: etag },
        json: disabled,
      },
    ])
    await client.bootstrap()
    const body = request<{ status: 'active' | 'disabled' }>('replaceOrganizationRoleStatus')
    expect(body.status).toBe('disabled')
    await expect(
      client.replaceOrganizationRoleStatus(
        role.owner_organization_id,
        role.id,
        body.status,
        etag,
        operationId,
      ),
    ).resolves.toEqual({ data: disabled, etag })
    verifyCalls()
  })
})
