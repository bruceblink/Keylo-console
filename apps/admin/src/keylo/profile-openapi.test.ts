import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('个人资料接口配对', () => {
  it('仅使用当前会话，写入必须携带来源、操作 ID 和强版本', () => {
    for (const id of ['getMyProfile', 'replaceMyProfile']) {
      const { path, operation } = located(id)
      expect(path).toBe('/account/profile')
      expect(operation['x-access-scope']).toBe('session')
      expect(operation['x-required-permission']).toBeUndefined()
      const response = dereference(operation.responses['200']!)
      expect(response.headers?.ETag.required).toBe(true)
      expect(response.headers?.['Cache-Control'].schema).toMatchObject({ const: 'no-store' })
    }
    const { operation } = located('replaceMyProfile')
    const headers = operation.parameters?.map(dereference).map((p) => p.name)
    expect(headers).toEqual(
      expect.arrayContaining(['Origin', 'If-Match', 'Idempotency-Key', 'X-Step-Up-Proof']),
    )
    expect(operation.security).toEqual([{ sessionCookie: [], csrfToken: [] }])
    for (const status of ['400', '401', '403', '409', '410', '412', '428', '429', '503']) {
      expect(operation.responses[status]).toBeDefined()
    }
  })

  it('客户端只读取和写入本人资料', async () => {
    const profile = {
      user_id: 'user-one',
      username: 'Test administrator',
      display_name: null,
      email_verified: true,
      totp_enabled: false,
      passkey_enabled: false,
      created_at: '2026-12-27T00:00:00Z',
    }
    const etag = `"${'a'.repeat(64)}"`
    const operationId = crypto.randomUUID()
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'getMyProfile', status: 200, responseHeaders: { ETag: etag }, json: profile },
      {
        id: 'replaceMyProfile',
        status: 200,
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
        responseHeaders: { ETag: etag },
        json: { user_id: profile.user_id },
      },
    ])
    await client.bootstrap()
    await expect(client.getMyProfile(profile.user_id)).resolves.toEqual({ data: profile, etag })
    await expect(
      client.replaceMyProfile(
        profile.user_id,
        request<{ display_name: string | null }>('replaceMyProfile'),
        etag,
        operationId,
      ),
    ).resolves.toEqual({ data: { user_id: profile.user_id }, etag })
    verifyCalls()
  })
})
