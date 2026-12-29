import { describe, expect, it } from 'vitest'

import { dereference, located, request, scenario, specification } from './openapi-pairing'

describe.skipIf(!specification)('消息中心接口配对', () => {
  it('仅使用当前会话，写入需要来源、防伪令牌和强版本', () => {
    for (const id of ['listInboxMessages', 'getInboxMessage', 'replaceInboxMessageState']) {
      const { operation } = located(id)
      expect(operation['x-access-scope']).toBe('session')
      expect(operation['x-required-permission']).toBeUndefined()
    }
    const { operation } = located('replaceInboxMessageState')
    const headers = operation.parameters?.map(dereference).map((p) => p.name)
    expect(headers).toEqual(expect.arrayContaining(['Origin', 'If-Match', 'Idempotency-Key']))
    expect(headers).not.toContain('X-Step-Up-Proof')
    expect(operation.security).toEqual([{ sessionCookie: [], csrfToken: [] }])
    for (const status of ['400', '401', '403', '404', '409', '410', '412', '428', '429', '503']) {
      expect(operation.responses[status]).toBeDefined()
    }
    for (const id of ['getInboxMessage', 'replaceInboxMessageState']) {
      const response = dereference(located(id).operation.responses['200']!)
      expect(response.headers?.ETag.required).toBe(true)
      expect(response.headers?.['Cache-Control'].schema).toMatchObject({ const: 'no-store' })
    }
  })

  it('直接读取分页和详情并更新个人状态', async () => {
    const message = {
      id: 'receipt-1',
      scope: 'organization' as const,
      title: '维护通知',
      published_at: '2026-12-26T12:00:00Z',
      read_at: null,
      starred: false,
    }
    const etag = `"${'a'.repeat(64)}"`
    const next = `"${'b'.repeat(64)}"`
    const operationId = crypto.randomUUID()
    const page = {
      items: [message],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
      unread_count: 1,
    }
    const result = { id: message.id, read_at: '2026-12-27T12:00:00Z', starred: false }
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'listInboxMessages',
        status: 200,
        query: { page: '1', page_size: '20', status: 'unread' },
        json: page,
      },
      {
        id: 'getInboxMessage',
        status: 200,
        pathParams: { message_id: message.id },
        responseHeaders: { ETag: etag },
        json: { ...message, body: '纯文本正文' },
      },
      {
        id: 'replaceInboxMessageState',
        status: 200,
        pathParams: { message_id: message.id },
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
        responseHeaders: { ETag: next },
        json: result,
      },
    ])
    await client.bootstrap()
    await expect(
      client.listInboxMessages({ page: 1, page_size: 20, status: 'unread' }),
    ).resolves.toEqual(page)
    await expect(client.getInboxMessage(message.id)).resolves.toEqual({
      data: { ...message, body: '纯文本正文' },
      etag,
    })
    await expect(
      client.replaceInboxMessageState(
        message.id,
        request('replaceInboxMessageState'),
        etag,
        operationId,
      ),
    ).resolves.toEqual({ data: result, etag: next })
    verifyCalls()
  })
})
