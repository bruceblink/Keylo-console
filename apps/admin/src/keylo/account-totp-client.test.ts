import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const bootstrap = {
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
}
const enrollment = {
  enrollment_id: 'a'.repeat(43),
  secret: 'JBSWY3DPEHPK3PXP',
  provisioning_uri: 'otpauth://totp/Keylo:test?secret=JBSWY3DPEHPK3PXP',
  expires_at: '2027-01-01T00:05:00Z',
}
const codes = Array.from(
  { length: 10 },
  (_, index) => `${index.toString(16).padStart(8, '0')}-00000000-00000000-00000000`,
)

it('通过同源会话和防伪令牌操作本人验证器', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(bootstrap))
    .mockResolvedValueOnce(Response.json({ enabled: false, required: false, available: true }))
    .mockResolvedValueOnce(Response.json(enrollment))
    .mockResolvedValueOnce(Response.json({ enabled: true, recovery_codes: codes }))
    .mockResolvedValueOnce(Response.json({ enabled: false }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await client.getAccountTotp()
  await client.enrollAccountTotp({ password: 'test-password' })
  await client.enableAccountTotp({
    enrollment_id: enrollment.enrollment_id,
    code: '012345',
    recovery_codes: true,
  })
  await client.disableAccountTotp({ password: 'test-password', code: '654321' })
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/bootstrap',
    '/api/v1/account/totp',
    '/api/v1/account/totp/enroll',
    '/api/v1/account/totp/verify',
    '/api/v1/account/totp/disable',
  ])
  for (const [, init] of fetcher.mock.calls.slice(2)) {
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' })
    if (!init) {
      throw new Error('缺少请求配置')
    }
    expect((init.headers as Headers).get('X-CSRF-Token')).toBe('csrf')
  }
  expect(fetcher.mock.calls[3]?.[1]?.body).toBe(
    JSON.stringify({
      enrollment_id: enrollment.enrollment_id,
      code: '012345',
      recovery_codes: true,
    }),
  )
})

it('拒绝无效验证码、错误结果和非验证器二维码', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(bootstrap))
    .mockResolvedValueOnce(
      Response.json({ ...enrollment, provisioning_uri: 'https://example.test' }),
    )
    .mockResolvedValueOnce(Response.json({ enabled: false }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(client.enrollAccountTotp({ password: 'test' })).rejects.toMatchObject({
    code: 'invalid_response',
  })
  await expect(
    client.enableAccountTotp({ enrollment_id: 'enrollment', code: 'bad', recovery_codes: true }),
  ).rejects.toMatchObject({ code: 'invalid_input' })
  await expect(
    client.enableAccountTotp({
      enrollment_id: enrollment.enrollment_id,
      code: '123456',
      recovery_codes: true,
    }),
  ).rejects.toMatchObject({ code: 'invalid_response' })
})
