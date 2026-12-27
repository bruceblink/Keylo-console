import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { sessionSchema } from './contracts'

const account = {
  id: 'user-1',
  name: 'Alice',
  user_class: 'internal_employee',
  status: 'active',
}
const pagination = { page: 2, page_size: 10, total: 11, total_pages: 2 }

function clientFor(data: unknown) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(data))
  return { client: new KeyloClient(fetcher), fetcher }
}

describe('平台账号客户端', () => {
  it('按原生字段发送筛选并传递取消信号', async () => {
    const { client, fetcher } = clientFor({ items: [account], pagination })
    const controller = new AbortController()
    await expect(
      client.listPlatformAccounts(
        {
          page: 2,
          page_size: 10,
          q: '  百分%_🙂  ',
          status: 'active',
          user_class: 'internal_employee',
        },
        controller.signal,
      ),
    ).resolves.toEqual({ items: [account], pagination })
    const [path, options] = fetcher.mock.calls[0]!
    if (typeof path !== 'string') {
      throw new Error('请求路径必须是字符串')
    }
    const url = new URL(path, 'https://console.example')
    expect(url.pathname).toBe('/api/v1/platform/accounts')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2',
      page_size: '10',
      q: '百分%_🙂',
      status: 'active',
      user_class: 'internal_employee',
    })
    expect(options?.signal).toBeInstanceOf(AbortSignal)
  })

  it('取消进行中的请求', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      (_path, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), {
            once: true,
          })
        }),
    )
    const controller = new AbortController()
    const pending = new KeyloClient(fetcher).listPlatformAccounts(
      { page: 1, page_size: 20 },
      controller.signal,
    )
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('拒绝控制字符、超长搜索、无效分页和未知筛选，不发送请求', async () => {
    const { client, fetcher } = clientFor({ items: [], pagination })
    const page = { page: 1, page_size: 20 }
    await Promise.all(
      ['', '   ', '\nAlice', 'Alice\u007f', '🙂'.repeat(129)].map((q) =>
        expect(client.listPlatformAccounts({ ...page, q })).rejects.toMatchObject({
          code: 'invalid_input',
        }),
      ),
    )
    const invalidParams = [
      { ...page, page: 0 },
      { ...page, page_size: 101 },
      { ...page, status: 'bad' },
      { ...page, extra: true },
    ]
    await Promise.all(
      invalidParams.map((params) =>
        expect(client.listPlatformAccounts(params as typeof page)).rejects.toMatchObject({
          code: 'invalid_input',
        }),
      ),
    )
    expect(fetcher).not.toHaveBeenCalled()
    await expect(
      client.listPlatformAccounts({ ...page, q: '🙂'.repeat(128) }),
    ).resolves.toBeDefined()
  })
})

describe('平台账号详情客户端', () => {
  it('详情校验身份、拒绝多余字段和非法类别', async () => {
    const { client, fetcher } = clientFor(account)
    await expect(client.getPlatformAccount('user-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/v1/platform/accounts/user-1')
    await expect(client.getPlatformAccount('other')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    const invalidAccounts = [
      { ...account, email: 'test@example.test' },
      { ...account, status: 'invited' },
      { ...account, user_class: 'service' },
    ]
    await Promise.all(
      invalidAccounts.map((bad) =>
        expect(clientFor(bad).client.getPlatformAccount('user-1')).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    const before = fetcher.mock.calls.length
    await expect(client.getPlatformAccount('user\u0000id')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(fetcher).toHaveBeenCalledTimes(before)
  })

  it('详情拒绝弱版本和不同账号', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(account, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...account, id: 'other' }, { headers: { ETag: etag } }),
      )
    const client = new KeyloClient(fetcher)
    await expect(client.getPlatformAccount('user-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getPlatformAccount('user-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})

describe('平台账号状态客户端', () => {
  it('读取强版本并用原操作头提交状态，拒绝不一致的响应', async () => {
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const session = {
      user: { id: 'actor', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: ['platform.accounts.read', 'platform.accounts.write'],
      csrf_token: 'csrf',
    }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(session))
      .mockResolvedValueOnce(Response.json(account, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...account, status: 'disabled' }, { headers: { ETag: next } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...account, status: 'active' }, { headers: { ETag: next } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...account, id: 'other', status: 'disabled' }, { headers: { ETag: next } }),
      )
    const client = new KeyloClient(fetcher)
    await client.session()
    await expect(client.getPlatformAccount('user-1')).resolves.toEqual({ data: account, etag })
    const input = { status: 'disabled' as const }
    await expect(
      client.replacePlatformAccountStatus('user-1', input, etag, 'operation-12345678', 'proof'),
    ).resolves.toEqual({ data: { ...account, status: 'disabled' }, etag: next })
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/accounts/user-1/status')
    expect(request).toMatchObject({ method: 'PUT', body: JSON.stringify(input) })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe('operation-12345678')
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(headers.get('X-CSRF-Token')).toBe('csrf')
    await expect(
      client.replacePlatformAccountStatus('user-1', input, etag, 'operation-12345678'),
    ).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(
      client.replacePlatformAccountStatus('user-1', input, etag, 'operation-12345678'),
    ).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(
      client.replacePlatformAccountStatus('user-1', input, 'W/' + etag, 'operation-12345678'),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(5)
  })

  it('会话接受独立的平台账号读取权限', () => {
    expect(
      sessionSchema.safeParse({
        user: { id: 'u1', name: 'Admin' },
        organizations: [],
        permissions: [],
        platform_permissions: ['platform.accounts.read', 'platform.accounts.write'],
        csrf_token: 'token',
      }).success,
    ).toBe(true)
  })
})
