import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const lifetime = { server_time: 1000, idle_expires_at: 1120, absolute_expires_at: 1300 }
const policy = {
  admin_idle_minutes: 15,
  admin_absolute_minutes: 480,
  user_idle_minutes: 30,
  user_absolute_minutes: 1440,
  version: 1,
}

it('发送活动和带版本、复验凭据的策略更新', async () => {
  const etag = `"${'a'.repeat(64)}"`
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        installation: 'ready',
        mode: 'standalone-admin',
        site_name: 'Keylo',
        public_url: null,
        mfa_setup_available: true,
        mfa_setup_required: false,
        modules: [],
        login_methods: ['password'],
        api_version: '1',
        csrf_token: 'csrf',
      }),
    )
    .mockResolvedValueOnce(Response.json(lifetime))
    .mockResolvedValueOnce(Response.json(policy, { headers: { ETag: etag } }))
    .mockResolvedValueOnce(Response.json({ ...policy, version: 2 }, { headers: { ETag: etag } }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  expect(await client.sessionActivity()).toEqual(lifetime)
  expect(await client.sessionPolicy()).toEqual({ data: policy, etag })
  const { version: _version, ...input } = policy
  await client.updateSessionPolicy(input, etag, '00000000-0000-4000-8000-000000000001', 'proof')
  const [, activity, read, update] = fetcher.mock.calls
  expect(activity[0]).toBe('/api/v1/session/activity')
  expect(activity[1]).toMatchObject({ method: 'POST', body: '{}' })
  expect(read[0]).toBe('/api/v1/platform/session-policy')
  expect(update[1]?.headers).toBeInstanceOf(Headers)
  const headers = update[1]?.headers as Headers
  expect(headers.get('If-Match')).toBe(etag)
  expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  expect(headers.get('X-CSRF-Token')).toBe('csrf')
  const body = update[1]?.body
  if (typeof body !== 'string') {
    throw new Error('策略请求正文应为 JSON 字符串')
  }
  expect(JSON.parse(body)).toEqual({
    admin_idle_minutes: 15,
    admin_absolute_minutes: 480,
    user_idle_minutes: 30,
    user_absolute_minutes: 1440,
  })
})

it('拒绝无效时间与策略范围', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        installation: 'ready',
        mode: 'standalone-admin',
        site_name: 'Keylo',
        public_url: null,
        mfa_setup_available: true,
        mfa_setup_required: false,
        modules: [],
        login_methods: ['password'],
        api_version: '1',
        csrf_token: 'csrf',
      }),
    )
    .mockResolvedValueOnce(Response.json({ ...lifetime, server_time: 1.5 }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(client.sessionActivity()).rejects.toMatchObject({ code: 'invalid_response' })
})
