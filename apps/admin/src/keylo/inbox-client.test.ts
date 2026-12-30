import { expect, it, vi } from 'vitest'

import { receiptKey } from './business-receipts'
import { KeyloClient } from './client'
import { inboxMessageSchema, inboxQuerySchema, inboxStateSchema } from './inbox-contracts'

const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const operation = 'operation-1234567890'
const message = {
  id: 'receipt-1',
  scope: 'organization' as const,
  title: 'Release notes',
  published_at: '2026-12-01T00:00:00Z',
  read_at: null,
  starred: false,
}
const page = {
  items: [message],
  pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  unread_count: 3,
}

function bootstrap() {
  return Response.json({
    installation: 'ready',
    mode: 'standalone-admin',
    site_name: 'Keylo',
    public_url: null,
    mfa_setup_available: true,
    mfa_setup_required: false,
    modules: ['resources', 'organization-management'],
    login_methods: ['password'],
    api_version: '1',
    csrf_token: 'csrf',
  })
}

it('严格校验消息、UTC 时间、查询词和状态字段', () => {
  expect(inboxMessageSchema.safeParse(message).success).toBe(true)
  expect(inboxMessageSchema.safeParse({ ...message, body: 'private' }).success).toBe(false)
  expect(
    inboxMessageSchema.safeParse({ ...message, published_at: '2026-12-01T00:00:00+08:00' }).success,
  ).toBe(false)
  expect(inboxQuerySchema.safeParse({ page: 1, page_size: 20, q: '名'.repeat(100) }).success).toBe(
    true,
  )
  for (const q of ['', ' a', 'a\nb', '名'.repeat(101)]) {
    expect(inboxQuerySchema.safeParse({ page: 1, page_size: 20, q }).success).toBe(false)
  }
  expect(inboxStateSchema.safeParse({ read: true, starred: false, body: 'x' }).success).toBe(false)
})

it('直接查询和更新本人收件记录，使用强版本和防伪令牌', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(bootstrap())
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(
      Response.json({ ...message, body: 'Plain text' }, { headers: { ETag: etag } }),
    )
    .mockResolvedValueOnce(
      Response.json(
        { id: message.id, read_at: '2026-12-02T00:00:00Z', starred: true },
        { headers: { ETag: nextEtag } },
      ),
    )
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(
    client.listInboxMessages({
      page: 1,
      page_size: 20,
      q: 'a%_中',
      status: 'unread',
      scope: 'organization',
      starred: false,
    }),
  ).resolves.toEqual(page)
  await expect(client.getInboxMessage(message.id)).resolves.toEqual({
    data: { ...message, body: 'Plain text' },
    etag,
  })
  await expect(
    client.replaceInboxMessageState(message.id, { read: true, starred: true }, etag, operation),
  ).resolves.toMatchObject({ data: { id: message.id, starred: true }, etag: nextEtag })
  const request = fetcher.mock.calls[1]![0]
  const listUrl = new URL(typeof request === 'string' ? request : '', 'http://localhost')
  expect(listUrl.pathname).toBe('/api/v1/inbox/messages')
  expect(Object.fromEntries(listUrl.searchParams)).toEqual({
    page: '1',
    page_size: '20',
    q: 'a%_中',
    status: 'unread',
    scope: 'organization',
    starred: 'false',
  })
  expect(fetcher.mock.calls[2]![0]).toBe('/api/v1/inbox/messages/receipt-1')
  expect(fetcher.mock.calls[3]![0]).toBe('/api/v1/inbox/messages/receipt-1/state')
  const headers = new Headers(fetcher.mock.calls[3]![1]?.headers)
  expect(headers.get('If-Match')).toBe(etag)
  expect(headers.get('Idempotency-Key')).toBe(operation)
  expect(headers.get('X-CSRF-Token')).toBe('csrf')
  expect(headers.has('X-Step-Up-Proof')).toBe(false)
  expect(fetcher.mock.calls[3]![1]?.body).toBe('{"read":true,"starred":true}')
})

it('拒绝错误目标、弱版本和不匹配的状态结果', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(bootstrap())
    .mockResolvedValueOnce(
      Response.json({ ...message, id: 'other', body: 'text' }, { headers: { ETag: etag } }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...message, body: 'text' }, { headers: { ETag: 'W/"weak"' } }),
    )
    .mockResolvedValueOnce(
      Response.json({ id: message.id, read_at: null, starred: false }, { headers: { ETag: etag } }),
    )
  const client = new KeyloClient(fetcher)
  await client.bootstrap()
  await expect(client.getInboxMessage(message.id)).rejects.toMatchObject({
    code: 'invalid_response',
  })
  await expect(client.getInboxMessage(message.id)).rejects.toMatchObject({
    code: 'invalid_response',
  })
  await expect(
    client.replaceInboxMessageState(message.id, { read: true, starred: false }, etag, operation),
  ).rejects.toMatchObject({ code: 'invalid_response' })
})

it('个人回执绑定当前账号和组织，不要求管理权限', () => {
  const session = {
    user: { id: 'user-1', name: 'alice' },
    organizations: [],
    permissions: [],
    platform_permissions: [],
    csrf_token: 'csrf',
    active_organization_id: 'org-1',
  }
  expect(
    receiptKey(session, { type: 'inbox', userId: 'user-1', organizationId: 'org-1' }, 'inbox'),
  ).toBeDefined()
  expect(
    receiptKey(session, { type: 'inbox', userId: 'user-1', organizationId: 'org-2' }, 'inbox'),
  ).toBeUndefined()
  expect(
    receiptKey(session, { type: 'inbox', userId: 'other', organizationId: 'org-1' }, 'inbox'),
  ).toBeUndefined()
})
