import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

it('读取并使用强版本、防伪令牌和操作 ID 保存个人页签', async () => {
  const etag = `"${'a'.repeat(64)}"`
  const next = `"${'b'.repeat(64)}"`
  const tabs = { tabs: [{ path: '/inbox', pinned: true }] }
  const operation = 'operation-1234567890'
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
    .mockResolvedValueOnce(Response.json({ tabs: [] }, { headers: { ETag: etag } }))
    .mockResolvedValueOnce(Response.json(tabs, { headers: { ETag: next } }))
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(client.getWorkspaceTabs()).resolves.toEqual({ data: { tabs: [] }, etag })
  await expect(client.replaceWorkspaceTabs(tabs, etag, operation)).resolves.toEqual({
    data: tabs,
    etag: next,
  })
  expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/account/workspace-tabs')
  expect(fetcher.mock.calls[2]?.[0]).toBe('/api/v1/account/workspace-tabs')
  const headers = new Headers(fetcher.mock.calls[2]?.[1]?.headers)
  expect(headers.get('If-Match')).toBe(etag)
  expect(headers.get('Idempotency-Key')).toBe(operation)
  expect(headers.get('X-CSRF-Token')).toBe('csrf')
  expect(headers.get('X-Step-Up-Proof')).toBeNull()
})

it('拒绝缺失或弱 ETag 以及非法页签响应', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ tabs: [] }, { headers: { ETag: 'W/"abc"' } }))
    .mockResolvedValueOnce(Response.json({ tabs: [{ path: '/inbox?x=1', pinned: false }] }))
  const client = new KeyloClient(fetcher)
  await expect(client.getWorkspaceTabs()).rejects.toMatchObject({ code: 'invalid_response' })
  await expect(client.getWorkspaceTabs()).rejects.toMatchObject({ code: 'invalid_response' })
})
