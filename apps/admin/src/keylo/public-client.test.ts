import { randomUUID } from 'node:crypto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { accountRequest, readOidc, PublicRequestError } from './public-client'

const fields: [string, string][] = [
  ['client_id', 'client'],
  ['scope', 'openid profile'],
]
const consent = {
  step: 'consent',
  client_name: 'Example',
  scope: 'openid profile',
  console_csrf_token: 'consent-csrf',
}

afterEach(() => vi.unstubAllGlobals())

describe('公共协议请求', () => {
  it('通过 Console 会话读取授权状态，禁用缓存和重定向', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(consent))
    vi.stubGlobal('fetch', fetcher)
    await expect(readOidc(fields, new AbortController().signal)).resolves.toEqual(consent)
    expect(fetcher.mock.calls[0][0]).toBe(
      '/v1/oidc/authorize?client_id=client&scope=openid+profile',
    )
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      headers: { Accept: 'application/json', 'X-Keylo-Oidc-Console': '1' },
      cache: 'no-store',
      redirect: 'error',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('拒绝未绑定会话的授权响应和异常字段', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ ...consent, redirect: 'https://evil.example' }))
      .mockResolvedValueOnce(Response.json({ ...consent, console_csrf_token: undefined }))
      .mockResolvedValueOnce(Response.json({ ...consent, step: 'login' }))
    vi.stubGlobal('fetch', fetcher)
    await expect(readOidc(fields, new AbortController().signal)).rejects.toBeInstanceOf(
      PublicRequestError,
    )
    await expect(readOidc(fields, new AbortController().signal)).rejects.toThrow('invalid')
    await expect(readOidc(fields, new AbortController().signal)).rejects.toThrow('invalid')
    await expect(readOidc(fields, new AbortController().signal)).rejects.toThrow('invalid')
    expect(fetcher).toHaveBeenCalledTimes(4)
  })

  it('只接受登录步骤的显式重新验证标记', async () => {
    const login = { step: 'login', client_name: 'Example', scope: 'openid' }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...login, console_reauthentication_required: true }))
      .mockResolvedValueOnce(Response.json({ ...login, console_reauthentication_required: false }))
      .mockResolvedValueOnce(Response.json({ ...consent, console_reauthentication_required: true }))
    vi.stubGlobal('fetch', fetcher)
    const read = () => readOidc(fields, new AbortController().signal)
    await expect(read()).resolves.toEqual({ ...login, console_reauthentication_required: true })
    await expect(read()).rejects.toThrow('invalid')
    await expect(read()).rejects.toThrow('invalid')
  })

  it('仅向指定账户接口发送 JSON', async () => {
    const password = `Aa1!${randomUUID()}`
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        success: true,
        data: { password_reset: true, password_change_required: true },
      }),
    )
    vi.stubGlobal('fetch', fetcher)
    await accountRequest('/v1/auth/password-reset/confirm', {
      token: 'test',
      new_password: password,
    })
    expect(fetcher.mock.calls[0][0]).toBe('/v1/auth/password-reset/confirm')
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST')
    const body = fetcher.mock.calls[0][1]?.body
    if (typeof body !== 'string') {
      throw new Error('Expected JSON body')
    }
    expect(JSON.parse(body).new_password === password).toBe(true)
  })

  it('邮箱确认先取得同源防伪令牌，并禁止缓存和重定向', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ csrf_token: 'test-csrf' }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { email_verified: true } }))
    vi.stubGlobal('fetch', fetcher)
    await accountRequest('/v1/auth/email-verification/confirm', { token: 'synthetic' })
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      '/api/v1/bootstrap',
      '/v1/auth/email-verification/confirm',
    ])
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { 'X-CSRF-Token': 'test-csrf' },
    })
  })

  it('接受重置后无需再次修改密码的新响应', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          success: true,
          data: { password_reset: true, password_change_required: false },
        }),
      ),
    )
    await expect(
      accountRequest('/v1/auth/password-reset/confirm', {
        token: 'synthetic',
        new_password: 'Synthetic1!',
      }),
    ).resolves.toBeUndefined()
  })

  it('拒绝 HTML、错误状态和缺少成功字段的账户响应', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('<html>fallback</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { status: 'accepted' } }, { status: 201 }),
      )
      .mockResolvedValueOnce(Response.json({ success: true, data: {} }))
    vi.stubGlobal('fetch', fetcher)
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(
          accountRequest('/v1/auth/password-reset/request', { identifier: 'test' }),
        ).rejects.toBeInstanceOf(PublicRequestError),
      ),
    )
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
