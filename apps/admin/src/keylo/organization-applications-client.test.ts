import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const application = {
  id: 'app-1',
  name: 'Browser application 01',
  slug: 'browser-app-01',
  kind: 'web',
  status: 'active',
}
const page = {
  items: [application],
  pagination: { page: 2, page_size: 20, total: 21, total_pages: 2 },
}
const response = (data: unknown, status = 200) => Response.json(data, { status })

describe('组织应用目录客户端', () => {
  it('使用组织路径和经过处理的搜索条件读取分页并传递取消信号', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(page))
    const client = new KeyloClient(fetcher)
    const signal = new AbortController().signal
    await expect(
      client.listOrganizationApplications(
        'org a',
        { q: '  A%_中  ', status: 'archived', page: 2, page_size: 20 },
        signal,
      ),
    ).resolves.toEqual(page)
    const [url, options] = fetcher.mock.calls[0]!
    expect(typeof url).toBe('string')
    const parsed = new URL(url as string, 'http://localhost')
    expect(parsed.pathname).toBe('/api/v1/organizations/org%20a/applications')
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      q: 'A%_中',
      status: 'archived',
      page: '2',
      page_size: '20',
    })
    expect(options).toMatchObject({ method: 'GET', signal })
  })

  it('拒绝非法查询、路径和响应中的额外字段', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ ...page, items: [{ ...application, secret: 'hidden' }] }))
    const client = new KeyloClient(fetcher)
    const invalid = [
      { q: '' },
      { q: 'a'.repeat(101) },
      { q: 'a\nb' },
      { status: 'unknown' },
      { page: 0 },
      { page_size: 101 },
      { extra: 'unexpected' },
    ]
    await Promise.all(
      invalid.map((params) =>
        expect(client.listOrganizationApplications('org', params as never)).rejects.toMatchObject({
          code: 'invalid_input',
        }),
      ),
    )
    await expect(client.listOrganizationApplications('..', {})).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(fetcher).not.toHaveBeenCalled()
    await expect(client.listOrganizationApplications('org', {})).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('保留服务端拒绝且接受所有合法类型和状态', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({ code: 'permission_denied', message: '', request_id: 'test' }, 403),
      )
      .mockResolvedValueOnce(
        response({
          ...page,
          items: [
            application,
            { ...application, id: 'app-2', kind: 'api', status: 'disabled' },
            { ...application, id: 'app-3', kind: 'worker', status: 'archived' },
          ],
        }),
      )
    const client = new KeyloClient(fetcher)
    await expect(client.listOrganizationApplications('org', {})).rejects.toMatchObject({
      status: 403,
    })
    await expect(client.listOrganizationApplications('org', {})).resolves.toMatchObject({
      items: [{ kind: 'web' }, { kind: 'api' }, { kind: 'worker' }],
    })
  })
})
