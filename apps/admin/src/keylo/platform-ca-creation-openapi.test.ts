import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台私有 CA 创建配对规格', () => {
  it.each([
    {
      id: 'createPlatformTrustDomain',
      path: '/platform/trust-domains',
      permission: 'platform.private_ca.trust_domains.write',
      additional: ['platform.private_ca.trust_domains.read'],
      body: { name: 'example.test' },
      result: { id: 'domain-1', name: 'example.test', status: 'active' },
    },
    {
      id: 'createPlatformCertificateProfile',
      path: '/platform/certificate-profiles',
      permission: 'platform.private_ca.profiles.write',
      additional: ['platform.private_ca.profiles.read', 'platform.private_ca.trust_domains.read'],
      body: {
        trust_domain_id: 'domain-1',
        name: 'server-default',
        version: '1',
        profile_type: 'server',
      },
      result: {
        id: 'profile-1',
        trust_domain_id: 'domain-1',
        trust_domain: 'example.test',
        name: 'server-default',
        version: '1',
        profile_type: 'server',
        status: 'draft',
        activation_available: true,
      },
    },
  ])(
    '$id 的权限、请求和响应与配对规格一致',
    async ({ id, path, permission, additional, body, result }) => {
      const operation = located(id)
      expect(operation).toMatchObject({ path, method: 'post' })
      expect(operation.operation).toMatchObject({
        'x-access-scope': 'platform',
        'x-required-permission': permission,
        'x-additional-required-permissions': additional,
      })
      const headers = operation.operation.parameters?.map(dereference).map((p) => p.name)
      expect(headers).toEqual(['Origin', 'Idempotency-Key', 'X-Step-Up-Proof'])
      expect(dereference(operation.operation.responses['201']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
      expect(request(id)).toEqual(body)
      for (const status of ['400', '401', '403', '409', '428', '429', '503']) {
        expect(operation.operation.responses[status]).toBeDefined()
      }
      const etag = `"${'a'.repeat(64)}"`
      const key = crypto.randomUUID()
      const { client, verifyCalls } = scenario([
        { id: 'getSession', status: 200 },
        {
          id,
          status: 201,
          headers: { 'Idempotency-Key': key, 'X-Step-Up-Proof': 'proof' },
          responseHeaders: { ETag: etag },
          json: result,
        },
      ])
      await client.session()
      const response =
        id === 'createPlatformTrustDomain'
          ? await client.createPlatformTrustDomain({ name: 'example.test' }, key, 'proof')
          : await client.createPlatformCertificateProfile(
              {
                trust_domain_id: 'domain-1',
                name: 'server-default',
                version: '1',
                profile_type: 'server',
              },
              key,
              'proof',
            )
      expect(response).toEqual({ data: result, etag })
      expect(spec()['x-implemented-operations']).toContain(id)
      verifyCalls()
    },
  )
})
