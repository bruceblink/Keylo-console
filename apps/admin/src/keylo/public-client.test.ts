import { randomUUID } from 'node:crypto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { accountRequest, loginOidc, readOidc, PublicRequestError } from './public-client'

const fields: [string, string][] = [
  ['client_id', 'client'],
  ['scope', 'openid profile'],
]
const consent = { step: 'consent', client_name: 'Example', scope: 'openid profile' }

afterEach(() => vi.unstubAllGlobals())

describe('公共协议请求', () => {
  it('按原路径读取并使用表单提交登录，禁用缓存和重定向', async () => {
    const password = `Aa1!${randomUUID()}`
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(consent))
    vi.stubGlobal('fetch', fetcher)
    await expect(readOidc(fields, new AbortController().signal)).resolves.toEqual(consent)
    await expect(loginOidc(fields, 'user', password)).resolves.toEqual(consent)
    expect(fetcher.mock.calls[0][0]).toBe(
      '/v1/oidc/authorize?client_id=client&scope=openid+profile',
    )
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
    })
    const [url, options] = fetcher.mock.calls[1]
    expect(url).toBe('/v1/oidc/login')
    const body = options?.body
    if (!(body instanceof URLSearchParams)) {
      throw new Error('Expected URLSearchParams')
    }
    expect(body.get('password') === password).toBe(true)
    expect(body.get('username')).toBe('user')
    expect(options).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
    })
  })

  it('拒绝异常响应和登录失败，不自动重试写入', async () => {
    const password = `Aa1!${randomUUID()}`
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ ...consent, redirect: 'https://evil.example' }))
    vi.stubGlobal('fetch', fetcher)
    await expect(loginOidc(fields, 'user', password)).rejects.toBeInstanceOf(PublicRequestError)
    await expect(readOidc(fields, new AbortController().signal)).rejects.toThrow('invalid')
    expect(fetcher).toHaveBeenCalledTimes(2)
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
