import { describe, expect, it } from 'vitest'

import {
  dereference,
  example,
  located,
  request,
  scenario,
  spec,
  specification,
} from './openapi-pairing'
import { platformWorkloadCandidatePageSchema } from './platform-workload-create-contracts'
import { platformWorkloadIdentitySchema } from './platform-workload-identity-contracts'

describe.skipIf(!specification)('平台工作负载身份创建配对规格', () => {
  it('核对创建权限、验证请求和强版本响应', () => {
    const id = 'createPlatformWorkloadIdentity'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({ path: '/platform/workload-identities', method: 'post' })
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.workload_identities.write',
      'x-additional-required-permissions': [
        'platform.workload_identities.read',
        'platform.private_ca.trust_domains.read',
      ],
    })
    expect(operation.parameters?.map(dereference).map((p) => p.name)).toEqual([
      'Origin',
      'Idempotency-Key',
      'X-Step-Up-Proof',
    ])
    expect(dereference(operation.responses['201']!).headers?.ETag).toMatchObject({
      required: true,
      schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
    })
    expect(request(id)).toEqual({
      certificate_pem: '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----',
      principal: { type: 'new_device', display_name: '设备一' },
    })
    expect(
      platformWorkloadIdentitySchema.safeParse(example(operation.responses['201']!)).success,
    ).toBe(true)
    for (const status of ['400', '401', '403', '404', '409', '428', '429', '503']) {
      expect(operation.responses[status]).toBeDefined()
    }
    expect(spec()['x-implemented-operations']).toContain(id)
  })

  it('通过统一客户端查询活动候选并核对分页参数', async () => {
    const id = 'listPlatformWorkloadIdentityCandidates'
    const { path, method, operation } = located(id)
    expect({ path, method }).toEqual({
      path: '/platform/workload-identity-candidates',
      method: 'get',
    })
    expect(operation).toMatchObject({
      'x-required-permission': 'platform.workload_identities.write',
      'x-additional-required-permissions': [
        'platform.workload_identities.read',
        'platform.private_ca.trust_domains.read',
      ],
    })
    expect(operation.parameters?.map(dereference).map((p) => p.name)).toEqual([
      'page',
      'page_size',
      'q',
    ])
    const expected = platformWorkloadCandidatePageSchema.parse(example(operation.responses['200']!))
    const { client, verifyCalls } = scenario([
      { id, status: 200, query: { page: '2', page_size: '10', q: '设备' } },
      { id, status: 403, query: { page: '2', page_size: '10', q: '设备' } },
    ])
    const params = { page: 2, page_size: 10, q: '设备' }
    await expect(client.listPlatformWorkloadIdentityCandidates(params)).resolves.toEqual(expected)
    await expect(client.listPlatformWorkloadIdentityCandidates(params)).rejects.toMatchObject({
      status: 403,
    })
    verifyCalls()
    expect(spec()['x-implemented-operations']).toContain(id)
  })
})
