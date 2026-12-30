import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import {
  applicationCreateSchema,
  applicationUpdateSchema,
} from './organization-application-contracts'

const application = {
  id: 'app-1',
  name: 'Browser application 01',
  slug: 'browser-app-01',
  kind: 'web' as const,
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

describe('组织应用写入客户端', () => {
  const detail = {
    ...application,
    description: null,
    contact_email: 'admin@example.com',
    api_base_url: 'https://example.com/api',
  }
  const etag = `"${'a'.repeat(64)}"`
  const operation = '00000000-0000-4000-8000-000000000001'

  it('按 UTF-8 字节、控制字符、标识和公开 HTTPS 地址规则校验写入', () => {
    const input = {
      slug: 'a-1',
      name: '名'.repeat(40),
      kind: 'api',
      description: null,
      contact_email: 'a@example.com',
      api_base_url: 'https://example.com/api',
    }
    expect(applicationCreateSchema.safeParse(input).success).toBe(true)
    expect(applicationCreateSchema.safeParse({ ...input, name: '名'.repeat(41) }).success).toBe(
      false,
    )
    for (const slug of ['-a', 'a-', 'A', 'a_b', 'a'.repeat(65), 'a\nb']) {
      expect(applicationCreateSchema.safeParse({ ...input, slug }).success).toBe(false)
    }
    for (const contact_email of ['a@@example.com', 'a@.com', 'a@com.', 'a b@example.com']) {
      expect(applicationCreateSchema.safeParse({ ...input, contact_email }).success).toBe(false)
    }
    for (const api_base_url of [
      'http://example.com',
      'https:example.com',
      'https://user@example.com',
      'https://@example.com',
      'https://example.com?',
      'https://example.com#',
      'https://example.com\\path',
    ]) {
      expect(applicationCreateSchema.safeParse({ ...input, api_base_url }).success).toBe(false)
    }
    expect(applicationCreateSchema.safeParse({ ...input, description: '\n' }).success).toBe(false)
    expect(applicationUpdateSchema.safeParse({ name: 'Name', kind: 'web' }).success).toBe(false)
  })

  it('读取详情并要求匹配的 ID 和强版本', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(detail, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json({ ...detail, id: 'other' }, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json(detail))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationApplication('org', 'app-1')).resolves.toEqual({
      data: detail,
      etag,
    })
    await expect(client.getOrganizationApplication('org', 'app-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getOrganizationApplication('org', 'app-1')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })

  it('写入校验输入、版本和原操作 ID，并传递二次验证证明', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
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
      .mockResolvedValueOnce(Response.json(detail, { status: 201, headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json(detail, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...detail, status: 'disabled' }, { headers: { ETag: etag } }),
      )
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    const input = {
      slug: detail.slug,
      name: detail.name,
      kind: detail.kind,
      description: null,
      contact_email: detail.contact_email,
      api_base_url: detail.api_base_url,
    } as const
    await client.createOrganizationApplication('org', input, operation, 'proof')
    const { slug: _slug, ...update } = input
    await client.replaceOrganizationApplication('org', 'app-1', update, etag, operation, 'proof')
    await client.replaceOrganizationApplicationStatus(
      'org',
      'app-1',
      'disabled',
      etag,
      operation,
      'proof',
    )
    for (const [index, method, path] of [
      [1, 'POST', '/applications'],
      [2, 'PUT', '/applications/app-1'],
      [3, 'PUT', '/applications/app-1/status'],
    ] as const) {
      const [url, options] = fetcher.mock.calls[index]!
      expect(url).toBe(`/api/v1/organizations/org${path}`)
      expect(options?.method).toBe(method)
      const headers = new Headers(options?.headers)
      expect(headers.get('Idempotency-Key')).toBe(operation)
      expect(headers.get('X-Step-Up-Proof')).toBe('proof')
      expect(headers.get('If-Match')).toBe(index === 1 ? null : etag)
    }
    await expect(
      client.createOrganizationApplication('org', { ...input, slug: 'Bad Slug' }, operation),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.replaceOrganizationApplication('org', 'app-1', update, 'W/"bad"', operation),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
})
