import { describe, expect, it } from 'vitest'

import { dereference, example, located, scenario, spec, specification } from './openapi-pairing'
import { platformWorkloadIdentityPageSchema } from './platform-workload-identity-contracts'

describe.skipIf(!specification)('平台工作负载身份目录配对规格', () => {
  it('使用独立读取权限并只返回绑定元数据', async () => {
    const id = 'listPlatformWorkloadIdentities'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({ path: '/platform/workload-identities', method: 'get' })
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.workload_identities.read',
    })
    expect(operation.parameters?.map(dereference).map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'q',
      'status',
    ])
    expect(spec().components.schemas.PlatformWorkloadIdentityStatus.enum).toEqual([
      'active',
      'revoked',
      'disabled',
    ])
    const expected = example(operation.responses['200']!)
    const params = { page: 2, page_size: 10, q: 'example.test', status: 'revoked' } as const
    const query = { page: '2', page_size: '10', q: 'example.test', status: 'revoked' }
    const { client, verifyCalls } = scenario([
      { id, status: 200, query },
      { id, status: 403, query },
    ])
    await expect(client.listPlatformWorkloadIdentities(params)).resolves.toEqual(expected)
    await expect(client.listPlatformWorkloadIdentities(params)).rejects.toMatchObject({
      status: 403,
    })
    verifyCalls()
    const page = platformWorkloadIdentityPageSchema.parse(expected)
    expect(Object.keys(page.items[0]!).sort()).toEqual([
      'id',
      'not_after',
      'not_before',
      'principal_id',
      'principal_type',
      'status',
      'trust_domain',
      'workload_path',
    ])
    expect(
      platformWorkloadIdentityPageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, organization_id: 'another-scope' }],
      }).success,
    ).toBe(false)
  })
})
