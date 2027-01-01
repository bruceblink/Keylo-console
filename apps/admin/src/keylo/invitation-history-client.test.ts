import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { canReinvite, invitationHistoryStatusSchema } from './invitation-history-contracts'

const item = {
  id: 'invitation-1',
  recipient: 'member@example.com',
  status: 'sent',
  created_at: '2026-12-27T12:00:00Z',
  expires_at: '2026-12-28T12:00:00Z',
}
const page = { items: [item], pagination: { page: 2, page_size: 20, total: 21, total_pages: 2 } }

describe('本人邀请记录接口', () => {
  it('编码字面查询并传递分页和取消信号', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(page))
    const client = new KeyloClient(fetcher)
    const signal = new AbortController().signal
    await expect(
      client.listOrganizationInvitations(
        'org a',
        { q: 'A%_中', status: 'failed', page: 2, page_size: 20 },
        signal,
      ),
    ).resolves.toEqual(page)
    const [url, options] = fetcher.mock.calls[0]!
    const parsed = new URL(url as string, 'http://localhost')
    expect(parsed.pathname).toBe('/api/v1/organizations/org%20a/invitations')
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      q: 'A%_中',
      status: 'failed',
      page: '2',
      page_size: '20',
    })
    expect(options).toMatchObject({ method: 'GET', signal })
  })

  it('拒绝非法参数、额外字段和凭据，保留服务错误', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ ...page, items: [{ ...item, credential: 'forbidden' }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ code: 'permission_denied', message: '', request_id: 'r' }, { status: 403 }),
      )
    const client = new KeyloClient(fetcher)
    const invalid = [
      { q: '' },
      { q: 'a\nb' },
      { q: '中'.repeat(85) },
      { status: 'other' },
      { page: 0 },
      { page: 1_000_001 },
      { page_size: 101 },
      { extra: 'x' },
    ]
    await Promise.all(
      invalid.map((params) =>
        expect(client.listOrganizationInvitations('org', params as never)).rejects.toMatchObject({
          code: 'invalid_input',
        }),
      ),
    )
    await expect(client.listOrganizationInvitations('..', {})).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(fetcher).not.toHaveBeenCalled()
    await expect(client.listOrganizationInvitations('org', {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.listOrganizationInvitations('org', {})).rejects.toMatchObject({
      status: 403,
    })
  })

  it('接受六种状态，仅允许未接受且非待发送的记录重新邀请', async () => {
    const statuses = invitationHistoryStatusSchema.options
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        ...page,
        items: statuses.map((status) => ({ ...item, id: status, status })),
      }),
    )
    const client = new KeyloClient(fetcher)
    await expect(
      client.listOrganizationInvitations('org', { q: '中'.repeat(84) }),
    ).resolves.toMatchObject({
      items: statuses.map((status) => ({ status })),
    })
    expect(statuses.filter(canReinvite)).toEqual(['sent', 'invalidated', 'expired', 'failed'])
  })
})
