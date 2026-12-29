import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台证书签发策略激活配对规格', () => {
  it('详情和激活核对权限、强版本与唯一状态字段', () => {
    const detail = located('getPlatformCertificateProfile')
    const activate = located('activatePlatformCertificateProfile')
    expect(detail).toMatchObject({
      path: '/platform/certificate-profiles/{profile_id}',
      method: 'get',
    })
    expect(detail.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.profiles.read',
    })
    expect(activate).toMatchObject({
      path: '/platform/certificate-profiles/{profile_id}/status',
      method: 'put',
    })
    expect(activate.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.profiles.write',
      'x-additional-required-permissions': ['platform.private_ca.profiles.read'],
    })
    for (const operation of [detail.operation, activate.operation]) {
      expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    expect(
      dereference(activate.operation.requestBody!.content!['application/json']!.schema),
    ).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string', enum: ['active'] } },
    })
    expect(spec().components.schemas.PlatformCertificateProfileDetail).toMatchObject({
      additionalProperties: false,
      properties: { version: { type: 'string' }, activation_available: { type: 'boolean' } },
    })
    for (const status of ['409', '412', '428']) {
      expect(activate.operation.responses[status]).toBeDefined()
    }
    expect(request('activatePlatformCertificateProfile')).toEqual({ status: 'active' })
  })

  it('发送同一操作 ID 和版本并核验响应', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const profile = {
      id: 'profile-draft',
      name: 'Example',
      trust_domain_id: 'domain-1',
      trust_domain: 'example.test',
      version: '9007199254740993',
      profile_type: 'server',
      status: 'draft',
      activation_available: true,
    }
    const updated = { ...profile, status: 'active', activation_available: false }
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'getPlatformCertificateProfile',
        status: 200,
        pathParams: { profile_id: profile.id },
        responseHeaders: { ETag: etag },
        json: profile,
      },
      {
        id: 'activatePlatformCertificateProfile',
        status: 200,
        pathParams: { profile_id: profile.id },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        responseHeaders: { ETag: next },
        json: updated,
      },
    ])
    await client.session()
    await expect(client.getPlatformCertificateProfile(profile.id)).resolves.toEqual({
      data: profile,
      etag,
    })
    await expect(
      client.activatePlatformCertificateProfile(
        profile.id,
        { status: 'active' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    verifyCalls()
  })
})
