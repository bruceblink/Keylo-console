import { describe, expect, it } from 'vitest'

import { dereference, located, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台证书续期恢复配对规格', () => {
  it('核对平台权限、强版本、空请求和响应字段', async () => {
    const read = located('getPlatformCertificateRenewalRecovery')
    const write = located('queuePlatformCertificateRenewalRecovery')
    const path = '/platform/certificates/{certificate_id}/renewal-recovery'
    expect(read).toMatchObject({ path, method: 'get' })
    expect(write).toMatchObject({ path, method: 'post' })
    expect(read.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.certificates.read',
      'x-additional-required-permissions': ['platform.private_ca.certificates.write'],
    })
    expect(write.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.certificates.write',
      'x-additional-required-permissions': ['platform.private_ca.certificates.read'],
    })
    expect(dereference(read.operation.responses['200']!).headers?.ETag).toMatchObject({
      required: true,
      schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
    })
    const body = write.operation.requestBody?.content?.['application/json']
    expect(dereference(body!.schema)).toMatchObject({
      type: 'object',
      additionalProperties: false,
    })
    expect(Object.keys(dereference(body!.schema).properties ?? {})).toHaveLength(0)
    for (const status of ['202', '409', '412', '428']) {
      expect(write.operation.responses[status]).toBeDefined()
    }
    expect(read.operation.responses['409']).toBeDefined()
    const etag = `"${'a'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'getPlatformCertificateRenewalRecovery',
        status: 200,
        pathParams: { certificate_id: 'cert-1' },
        responseHeaders: { ETag: etag },
        json: { certificate_id: 'cert-1' },
      },
      {
        id: 'queuePlatformCertificateRenewalRecovery',
        status: 202,
        pathParams: { certificate_id: 'cert-1' },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        json: { certificate_id: 'cert-1', status: 'queued' },
      },
    ])
    await client.session()
    await expect(client.getPlatformCertificateRenewalRecovery('cert-1')).resolves.toEqual({
      data: { certificate_id: 'cert-1' },
      etag,
    })
    await expect(
      client.queuePlatformCertificateRenewalRecovery('cert-1', etag, operation, 'proof'),
    ).resolves.toEqual({ certificate_id: 'cert-1', status: 'queued' })
    verifyCalls()
  })
})
