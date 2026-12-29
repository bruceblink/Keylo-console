import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'
import { platformTrustDomainSchema } from './platform-trust-domain-contracts'

describe.skipIf(!specification)('平台信任域停用配对规格', () => {
  it('详情和停用核对权限、强版本与唯一状态字段', () => {
    const detail = located('getPlatformTrustDomain')
    const disable = located('disablePlatformTrustDomain')
    expect(detail).toMatchObject({
      path: '/platform/trust-domains/{trust_domain_id}',
      method: 'get',
    })
    expect(detail.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.trust_domains.read',
    })
    expect(disable).toMatchObject({
      path: '/platform/trust-domains/{trust_domain_id}/status',
      method: 'put',
    })
    expect(disable.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.trust_domains.write',
      'x-additional-required-permissions': ['platform.private_ca.trust_domains.read'],
    })
    for (const operation of [detail.operation, disable.operation]) {
      expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    expect(
      dereference(disable.operation.requestBody!.content!['application/json']!.schema),
    ).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string', enum: ['disabled'] } },
    })
    expect(spec().components.schemas.PlatformTrustDomain).toMatchObject({
      additionalProperties: false,
      required: ['id', 'name', 'status'],
    })
    expect(disable.operation.responses['409']).toBeDefined()
    expect(disable.operation.responses['412']).toBeDefined()
    expect(disable.operation.responses['428']).toBeDefined()
    expect(request('disablePlatformTrustDomain')).toEqual({ status: 'disabled' })
  })

  it('发送同一操作 ID 和版本并核验响应', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const domain = platformTrustDomainSchema.parse({
      id: 'domain-1',
      name: 'example.test',
      status: 'active',
    })
    const updated = { ...domain, status: 'disabled' }
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'getPlatformTrustDomain',
        status: 200,
        pathParams: { trust_domain_id: domain.id },
        responseHeaders: { ETag: etag },
        json: domain,
      },
      {
        id: 'disablePlatformTrustDomain',
        status: 200,
        pathParams: { trust_domain_id: domain.id },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        responseHeaders: { ETag: next },
        json: updated,
      },
    ])
    await client.session()
    await expect(client.getPlatformTrustDomain(domain.id)).resolves.toEqual({ data: domain, etag })
    await expect(
      client.disablePlatformTrustDomain(
        domain.id,
        { status: 'disabled' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    verifyCalls()
  })
})
