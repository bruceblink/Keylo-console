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
import { platformIdentitySourceDetailSchema } from './platform-identity-source-contracts'

describe.skipIf(!specification)('平台身份源状态配对规格', () => {
  it('详情与状态操作分别检查权限和强版本', () => {
    const detail = located('getPlatformIdentitySource')
    const write = located('replacePlatformIdentitySourceStatus')
    expect(detail).toMatchObject({ path: '/platform/identity-sources/{source_id}', method: 'get' })
    expect(detail.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.identity_sources.read',
    })
    expect(write).toMatchObject({
      path: '/platform/identity-sources/{source_id}/status',
      method: 'put',
    })
    expect(write.operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.identity_sources.write',
      'x-additional-required-permissions': ['platform.identity_sources.read'],
    })
    expect(write.operation.responses['428']).toBeDefined()
    expect(write.operation.responses['412']).toBeDefined()
    for (const operation of [detail.operation, write.operation]) {
      const response = dereference(operation.responses['200']!)
      expect(response.headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    expect(spec().components.schemas.PlatformIdentitySourceStatusUpdate).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['active'],
      properties: { active: { type: 'boolean' } },
    })
    expect(request('replacePlatformIdentitySourceStatus')).toEqual({ active: false })
  })

  it('按配对响应发送状态、版本和操作 ID', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operation = crypto.randomUUID()
    const source = platformIdentitySourceDetailSchema.parse(
      example(located('getPlatformIdentitySource').operation.responses['200']!),
    )
    const { connection: _connection, ...publicSource } = source
    const updated = { ...publicSource, id: 'source-1', active: false }
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      {
        id: 'replacePlatformIdentitySourceStatus',
        status: 200,
        pathParams: { source_id: 'source-1' },
        headers: {
          'If-Match': etag,
          'Idempotency-Key': operation,
          'X-Step-Up-Proof': 'proof',
        },
        responseHeaders: { ETag: next },
        json: updated,
      },
    ])
    await client.session()
    await expect(
      client.replacePlatformIdentitySourceStatus(
        'source-1',
        { active: false },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    verifyCalls()
  })
})
