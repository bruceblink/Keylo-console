import { describe, expect, it } from 'vitest'

import { example, located, scenario, specification } from './openapi-pairing'
import { platformCertificatePageSchema } from './platform-certificate-contracts'

describe.skipIf(!specification)('平台证书目录配对规格', () => {
  it('使用独立权限与只读字段，转发分页和状态条件', async () => {
    const id = 'listPlatformCertificates'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({ path: '/platform/certificates', method: 'get' })
    expect(operation['x-required-permission']).toBe('platform.private_ca.certificates.read')
    const expected = example(operation.responses['200']!)
    const { client, verifyCalls } = scenario([
      { id, status: 200, query: { page: '2', page_size: '10', status: 'revoked' } },
    ])
    await expect(
      client.listPlatformCertificates({ page: 2, page_size: 10, status: 'revoked' }),
    ).resolves.toEqual(expected)
    verifyCalls()
    const page = platformCertificatePageSchema.parse(expected)
    expect(
      platformCertificatePageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, chain_pem: 'unexpected' }],
      }).success,
    ).toBe(false)
  })
})
