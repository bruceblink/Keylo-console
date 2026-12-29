import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, spec, specification } from './openapi-pairing'
import { platformCertificateSchema } from './platform-certificate-contracts'

describe.skipIf(!specification)('平台证书撤销配对规格', () => {
  it('详情和撤销核对权限、强版本与唯一请求字段', () => {
    const detail = located('getPlatformCertificate')
    const revoke = located('revokePlatformCertificate')
    expect(detail).toMatchObject({ path: '/platform/certificates/{certificate_id}', method: 'get' })
    expect(detail.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.certificates.read',
    })
    expect(revoke).toMatchObject({
      path: '/platform/certificates/{certificate_id}/revocation',
      method: 'put',
    })
    expect(revoke.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.private_ca.certificates.write',
      'x-additional-required-permissions': ['platform.private_ca.certificates.read'],
    })
    for (const operation of [detail.operation, revoke.operation]) {
      expect(dereference(operation.responses['200']!).headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    const body = revoke.operation.requestBody?.content?.['application/json']
    expect(body).toBeDefined()
    expect(dereference(body!.schema)).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['reason'],
      properties: { reason: { type: 'string' } },
    })
    expect(revoke.operation.responses['428']).toBeDefined()
    expect(revoke.operation.responses['412']).toBeDefined()
  })

  it('发送配对版本和同一个操作 ID，校验撤销响应', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const source = platformCertificateSchema.parse({
      id: 'cert-1',
      serial_number: 'serial-1',
      subject: 'CN=example',
      trust_domain: 'example.test',
      status: 'issued',
      not_before: '2026-01-01T00:00:00Z',
      not_after: '2027-01-01T00:00:00Z',
    })
    expect(spec().components.schemas.PlatformCertificate).toMatchObject({
      additionalProperties: false,
      required: [
        'id',
        'serial_number',
        'subject',
        'trust_domain',
        'status',
        'not_before',
        'not_after',
      ],
    })
    const updated = { ...source, id: 'cert-1', status: 'revoked' }
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'getPlatformCertificate',
        status: 200,
        pathParams: { certificate_id: 'cert-1' },
        responseHeaders: { ETag: etag },
        json: source,
      },
      {
        id: 'revokePlatformCertificate',
        status: 200,
        pathParams: { certificate_id: 'cert-1' },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        responseHeaders: { ETag: next },
        json: updated,
      },
    ])
    await client.session()
    await expect(client.getPlatformCertificate('cert-1')).resolves.toEqual({ data: source, etag })
    await expect(
      client.revokePlatformCertificate(
        'cert-1',
        request('revokePlatformCertificate'),
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    verifyCalls()
  })
})
