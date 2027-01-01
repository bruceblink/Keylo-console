import { describe, expect, it } from 'vitest'

import { dereference, example, located, scenario, spec, specification } from './openapi-pairing'
import { platformCertificateProfilePageSchema } from './platform-certificate-profile-contracts'

describe.skipIf(!specification)('平台证书签发策略目录配对规格', () => {
  it('以专用权限读取公开字段，发送分页和状态条件', async () => {
    const id = 'listPlatformCertificateProfiles'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({ path: '/platform/certificate-profiles', method: 'get' })
    expect(Object.keys(spec().paths[path]!).sort()).toEqual(['get', 'post'])
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.profiles.read',
    })
    expect(operation.parameters?.map(dereference).map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'q',
      'status',
    ])
    expect(spec().components.schemas.PlatformCertificateProfileStatus.enum).toEqual([
      'draft',
      'active',
      'retired',
      'revoked',
    ])
    const expected = example(operation.responses['200']!)
    const params = { page: 2, page_size: 10, q: 'example', status: 'revoked' } as const
    const query = { page: '2', page_size: '10', q: 'example', status: 'revoked' }
    const { client, verifyCalls } = scenario([
      { id, status: 200, query },
      { id, status: 403, query },
    ])
    await expect(client.listPlatformCertificateProfiles(params)).resolves.toEqual(expected)
    await expect(client.listPlatformCertificateProfiles(params)).rejects.toMatchObject({
      status: 403,
    })
    verifyCalls()
    const page = platformCertificateProfilePageSchema.parse(expected)
    expect(Object.keys(page.items[0]!).sort()).toEqual([
      'id',
      'name',
      'profile_type',
      'status',
      'trust_domain',
      'trust_domain_id',
      'version',
    ])
    expect(
      platformCertificateProfilePageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, version: '9007199254740993' }],
      }).success,
    ).toBe(true)
    expect(
      platformCertificateProfilePageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, version: 9007199254740992 }],
      }).success,
    ).toBe(false)
    expect(
      platformCertificateProfilePageSchema.safeParse({
        ...page,
        items: [{ ...page.items[0]!, organization_id: 'other-organization' }],
      }).success,
    ).toBe(false)
  })
})
