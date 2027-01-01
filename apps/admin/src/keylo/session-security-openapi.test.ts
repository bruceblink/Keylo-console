import { describe, expect, it } from 'vitest'

import { request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('会话时限与策略接口配对', () => {
  it('按规格读取时限并更新平台策略', async () => {
    const lifetime = { server_time: 1000, idle_expires_at: 1900, absolute_expires_at: 4900 }
    const input = request<{
      admin_idle_minutes: number
      admin_absolute_minutes: number
      user_idle_minutes: number
      user_absolute_minutes: number
    }>('replacePlatformSessionPolicy')
    const policy = { ...input, version: 1 }
    const etag = `"${'a'.repeat(64)}"`
    const operation = '00000000-0000-4000-8000-000000000001'
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'recordSessionActivity',
        status: 200,
        json: lifetime,
        headers: { 'X-Session-ID': 'login-one' },
      },
      {
        id: 'getPlatformSessionPolicy',
        status: 200,
        json: policy,
        responseHeaders: { ETag: etag },
      },
      {
        id: 'replacePlatformSessionPolicy',
        status: 200,
        json: { ...policy, version: 2 },
        headers: { 'If-Match': etag, 'Idempotency-Key': operation, 'X-Step-Up-Proof': 'proof' },
        responseHeaders: { ETag: etag },
      },
    ])
    await client.bootstrap()
    await expect(client.sessionActivity('login-one')).resolves.toEqual(lifetime)
    await expect(client.sessionPolicy()).resolves.toEqual({ data: policy, etag })
    await expect(client.updateSessionPolicy(input, etag, operation, 'proof')).resolves.toEqual({
      data: { ...policy, version: 2 },
      etag,
    })
    verifyCalls()
  })
})
