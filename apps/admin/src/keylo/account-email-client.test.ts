import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  public_url: null,
  mfa_setup_available: true,
  mfa_setup_required: false,
  account_email_enabled: true,
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'test-csrf',
}
const id = '8c49ead6-28e4-4f70-8625-1681e15e9493'
const state = {
  email: 'old@example.test',
  email_verified: false,
  recovery_eligible: false,
  available: true,
  pending: { id, email: 'new@example.test', expires_at: '2027-01-01T12:00:00Z' },
}

it('本人邮箱操作使用同源会话和防伪令牌', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(bootstrap))
    .mockResolvedValueOnce(Response.json(state))
    .mockResolvedValueOnce(Response.json(state, { status: 202 }))
    .mockResolvedValueOnce(Response.json(state, { status: 202 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await client.getAccountEmail()
  await client.requestAccountEmail({
    email: state.pending.email,
    password: 'synthetic',
    code: '123456',
  })
  await client.resendAccountEmail(id, { password: 'synthetic', code: '654321' })
  await client.cancelAccountEmail(id)
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
    '/api/v1/bootstrap',
    '/api/v1/account/email',
    '/api/v1/account/email/requests',
    `/api/v1/account/email/requests/${id}/resend`,
    `/api/v1/account/email/requests/${id}`,
  ])
  for (const [, options] of fetcher.mock.calls.slice(2)) {
    if (!options) {
      throw new Error('缺少请求配置')
    }
    expect(options).toMatchObject({
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
    expect((options.headers as Headers).get('X-CSRF-Token')).toBe('test-csrf')
  }
})

it('拒绝异常邮箱状态和无效复验输入，兼容旧引导响应', async () => {
  const { account_email_enabled: _, ...oldBootstrap } = bootstrap
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(oldBootstrap))
    .mockResolvedValueOnce(Response.json({ ...state, pending: { ...state.pending, id: 'bad' } }))
  const client = new KeyloClient(fetcher)
  await expect(client.bootstrap()).resolves.toMatchObject({ installation: 'ready' })
  await expect(client.getAccountEmail()).rejects.toMatchObject({ code: 'invalid_response' })
  await expect(
    client.requestAccountEmail({ email: 'new@example.test', password: 'x', code: 'bad' }),
  ).rejects.toMatchObject({ code: 'invalid_input' })
  expect(fetcher).toHaveBeenCalledTimes(2)
})
