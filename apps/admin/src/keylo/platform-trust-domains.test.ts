import { describe, expect, it } from 'vitest'

import { dereference, example, located, scenario, spec, specification } from './openapi-pairing'
import { platformTrustDomainPageSchema } from './platform-trust-domain-contracts'

describe.skipIf(!specification)('平台信任域目录配对规格', () => {
  it('以专用权限读取公开字段，发送分页和状态条件', async () => {
    const id = 'listPlatformTrustDomains'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({ path: '/platform/trust-domains', method: 'get' })
    expect(Object.keys(spec().paths[path]!).sort()).toEqual(['get', 'post'])
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.trust_domains.read',
    })
    expect(operation.parameters?.map(dereference).map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'q',
      'status',
    ])
    expect(spec().components.schemas.PlatformTrustDomainStatus.enum).toEqual([
      'active',
      'disabled',
      'retired',
    ])
    const expected = example(operation.responses['200']!)
    const params = { page: 2, page_size: 10, q: 'example.test', status: 'disabled' } as const
    const query = { page: '2', page_size: '10', q: 'example.test', status: 'disabled' }
    const { client, verifyCalls } = scenario([
      { id, status: 200, query },
      { id, status: 403, query },
    ])
    await expect(client.listPlatformTrustDomains(params)).resolves.toEqual(expected)
    await expect(client.listPlatformTrustDomains(params)).rejects.toMatchObject({ status: 403 })
    verifyCalls()
    const page = platformTrustDomainPageSchema.parse(expected)
    expect(Object.keys(page.items[0]!).sort()).toEqual(['id', 'name', 'status'])
    expect(
      platformTrustDomainPageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, organization_id: 'other-organization' }],
      }).success,
    ).toBe(false)
  })
})
