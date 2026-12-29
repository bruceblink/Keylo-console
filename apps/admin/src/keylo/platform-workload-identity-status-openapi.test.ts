import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台工作负载绑定状态配对规格', () => {
  it('核对详情、写权限、强版本及可选原因', () => {
    const detail = located('getPlatformWorkloadIdentity')
    const update = located('replacePlatformWorkloadIdentityStatus')
    expect(detail).toMatchObject({
      path: '/platform/workload-identities/{binding_id}',
      method: 'get',
    })
    expect(detail.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.workload_identities.read',
    })
    expect(update).toMatchObject({
      path: '/platform/workload-identities/{binding_id}/status',
      method: 'put',
    })
    expect(update.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.workload_identities.write',
      'x-additional-required-permissions': ['platform.workload_identities.read'],
    })
    for (const operation of [detail.operation, update.operation]) {
      expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    const schema = dereference(update.operation.requestBody!.content!['application/json']!.schema)
    expect(schema).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string' }, reason: { type: 'string' } },
    })
    expect(schema.properties?.status.enum).toEqual(['disabled', 'revoked'])
    expect(spec().components.schemas.PlatformWorkloadIdentity).toMatchObject({
      additionalProperties: false,
    })
    for (const status of ['409', '412', '428']) {
      expect(update.operation.responses[status]).toBeDefined()
    }
    expect(request('replacePlatformWorkloadIdentityStatus')).toMatchObject({ status: 'disabled' })
  })

  it('发送原操作 ID 和版本并核验响应', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const binding = {
      id: 'binding-1',
      principal_id: 'principal-1',
      principal_type: 'service',
      trust_domain: 'example.test',
      workload_path: '/service/api',
      status: 'active',
      not_before: '2026-01-01T00:00:00Z',
      not_after: '2027-01-01T00:00:00Z',
    }
    const updated = { ...binding, status: 'disabled' }
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'getPlatformWorkloadIdentity',
        status: 200,
        pathParams: { binding_id: binding.id },
        responseHeaders: { ETag: etag },
        json: binding,
      },
      {
        id: 'replacePlatformWorkloadIdentityStatus',
        status: 200,
        pathParams: { binding_id: binding.id },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        responseHeaders: { ETag: next },
        json: updated,
      },
    ])
    await client.session()
    await expect(client.getPlatformWorkloadIdentity(binding.id)).resolves.toEqual({
      data: binding,
      etag,
    })
    await expect(
      client.replacePlatformWorkloadIdentityStatus(
        binding.id,
        { status: 'disabled' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    verifyCalls()
  })
})
