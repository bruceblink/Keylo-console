import { describe, expect, it, vi } from 'vitest'

import { KeyloClient, KeyloError } from './client'
import { directoryQuery, directoryTextSchema } from './directory-query'

describe('业务目录查询', () => {
  it('按 Unicode 字符限制长度，先拒绝控制字符并保留字面通配符', () => {
    expect(directoryTextSchema.parse('  😀%_  ')).toBe('😀%_')
    expect(directoryTextSchema.safeParse('😀'.repeat(100)).success).toBe(true)
    for (const value of ['', '  ', 'a\nb', '\tvalue', '😀'.repeat(101)]) {
      expect(directoryTextSchema.safeParse(value).success).toBe(false)
    }
  })

  it('拒绝未知条件和不适用状态', () => {
    expect(directoryQuery({ q: '  A%_  ', status: 'disabled', page: 2 }, 'member')).toBe(
      '?q=A%25_&status=disabled&page=2',
    )
    expect(() => directoryQuery({ status: 'draft' }, 'member')).toThrow(KeyloError)
    expect(() => directoryQuery({ status: 'active' }, 'page')).toThrow(KeyloError)
    expect(() => directoryQuery({ page: 0 }, 'page')).toThrow(KeyloError)
    const extra = { page: 1, unknown: true }
    expect(() => directoryQuery(extra, 'page')).toThrow(KeyloError)
  })

  it('所有目录接口传递筛选、分页和取消信号', async () => {
    const empty = { items: [], pagination: { page: 2, page_size: 20, total: 0, total_pages: 0 } }
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(empty))
    const client = new KeyloClient(fetcher)
    const signal = new AbortController().signal
    const page = { q: '  中文%_ ', page: 2, page_size: 20 }
    const member = { ...page, status: 'disabled' as const }
    const announcement = { ...page, status: 'withdrawn' as const }
    await client.listOrganizationMembers('org', member, signal)
    await client.listOrganizationRoles('org', member, signal)
    await client.listOrganizationRoleMembers('org', 'role', member, signal)
    await client.listOrganizationFiles('org', page, signal)
    await client.listPlatformAnnouncements(announcement, signal)
    await client.listOrganizationAnnouncements('org', announcement, signal)
    await client.listPublishedAnnouncements(page, signal)
    await client.listPublishedOrganizationAnnouncements('org', page, signal)
    await client.listPlatformParameters(page, signal)
    await client.listOrganizationParameters('org', page, signal)
    const paths = [
      '/organizations/org/members',
      '/organizations/org/roles',
      '/organizations/org/roles/role/members',
      '/organizations/org/files',
      '/platform/announcements',
      '/organizations/org/announcements',
      '/published-announcements',
      '/organizations/org/published-announcements',
      '/platform/parameters',
      '/organizations/org/parameters',
    ]
    for (const [index, [url, init]] of fetcher.mock.calls.entries()) {
      if (typeof url !== 'string') {
        throw new Error('请求地址必须为字符串')
      }
      const parsed = new URL(url, 'https://example.test')
      expect(parsed.pathname).toBe(`/api/v1${paths[index]}`)
      expect(parsed.searchParams.get('q')).toBe('中文%_')
      expect(parsed.searchParams.get('page')).toBe('2')
      expect(parsed.searchParams.get('page_size')).toBe('20')
      expect(parsed.searchParams.get('status')).toBe(
        index < 3 ? 'disabled' : index === 4 || index === 5 ? 'withdrawn' : null,
      )
      expect(init).toMatchObject({ method: 'GET', signal })
    }
    expect(fetcher).toHaveBeenCalledTimes(paths.length)
  })
})
