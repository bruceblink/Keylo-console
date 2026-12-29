import { describe, expect, it, vi } from 'vitest'

import {
  announcementWriteSchema,
  dictionaryQuerySchema,
  dictionarySchema,
  workbenchSchema,
} from './business-contracts'
import { KeyloClient } from './client'

const announcement = {
  title: '公告',
  body: '正文',
  audience: 'all',
  starts_at: '2026-01-01T00:00:00.000001Z',
  ends_at: '2026-01-01T00:00:00.000002+00:00',
}
const workbench = {
  scope: 'organization',
  organization_id: 'org',
  welcome_message: '',
  announcement_limit: 1,
  show_activity: false,
  counts: {},
  announcements: [],
  recent_activity: [],
}

describe('业务规格边界', () => {
  it('按 Unicode 字符计数并保留微秒顺序', () => {
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '𠮷'.repeat(120) }).success,
    ).toBe(true)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '𠮷'.repeat(121) }).success,
    ).toBe(false)
    expect(announcementWriteSchema.safeParse(announcement).success).toBe(true)
    expect(
      announcementWriteSchema.safeParse({
        ...announcement,
        ends_at: '2026-01-01T00:00:00.000001Z',
      }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({
        ...announcement,
        starts_at: '2026-01-01T00:00:00.0000001Z',
      }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '\u00a0标题' }).success,
    ).toBe(false)
    expect(
      announcementWriteSchema.safeParse({ ...announcement, title: '\ufeff标题' }).success,
    ).toBe(true)
  })

  it('拒绝重复字典项和超出设置的工作台内容', () => {
    const item = { value: 'one', label: 'One', enabled: true, is_public: true }
    expect(
      dictionarySchema.safeParse({
        code: 'test',
        name: 'Test',
        enabled: true,
        is_public: true,
        items: [item, item],
      }).success,
    ).toBe(false)
    const published = {
      id: 'a',
      scope: 'platform',
      title: '标题',
      body: '正文',
      published_at: '2026-01-01T00:00:00Z',
      starts_at: null,
      ends_at: null,
    }
    expect(workbenchSchema.safeParse({ ...workbench, announcements: [published] }).success).toBe(
      true,
    )
    expect(
      workbenchSchema.safeParse({ ...workbench, announcements: [published, published] }).success,
    ).toBe(false)
    expect(workbenchSchema.safeParse({ ...workbench, recent_activity: [{}] }).success).toBe(false)
  })

  it('验证字典列表的搜索边界和布尔筛选', () => {
    expect(
      dictionaryQuerySchema.safeParse({
        page: 2,
        page_size: 50,
        q: '工单 type',
        enabled: false,
        is_public: true,
      }).success,
    ).toBe(true)
    for (const query of [
      { q: '' },
      { q: ' 名称' },
      { q: '名称\n编码' },
      { q: '字'.repeat(81) },
      { enabled: 'false' },
      { is_public: 1 },
      { page: 0 },
      { unknown: true },
    ]) {
      expect(dictionaryQuerySchema.safeParse(query).success).toBe(false)
    }
  })

  it('将字典列表筛选编码到当前组织 API，并在无效输入前停止请求', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        items: [],
        pagination: { page: 2, page_size: 50, total: 0, total_pages: 0 },
      }),
    )
    const client = new KeyloClient(fetcher)
    await client.listOrganizationDictionaries('org-1', {
      page: 2,
      page_size: 50,
      q: 'ticket type',
      enabled: false,
      is_public: true,
    })
    const request = fetcher.mock.calls[0]?.[0]
    expect(request).toBeTypeOf('string')
    if (typeof request !== 'string') {
      throw new Error('模拟请求路径不是字符串')
    }
    const url = new URL(request, 'https://console.example')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2',
      page_size: '50',
      q: 'ticket type',
      enabled: 'false',
      is_public: 'true',
    })
    await expect(client.listPlatformDictionaries({ q: ' too long ' })).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetcher).toHaveBeenCalledOnce()
  })
})

describe('工作台规格边界', () => {
  it('工作台只在平台范围接受账号状态动作和目标', () => {
    const activity = {
      id: 'event-1',
      action: 'account.disable',
      result: 'success',
      target_type: 'account',
      target_id: 'user-1',
      occurred_at: '2026-01-01T00:00:00Z',
      operation_id: 'operation-12345678',
    }
    const platform = {
      scope: 'platform',
      welcome_message: '',
      announcement_limit: 1,
      show_activity: true,
      counts: {},
      announcements: [],
      recent_activity: [activity],
    }
    for (const action of ['account.enable', 'account.disable']) {
      const recent_activity = [{ ...activity, action }]
      expect(workbenchSchema.safeParse({ ...platform, recent_activity }).success).toBe(true)
      expect(
        workbenchSchema.safeParse({ ...workbench, show_activity: true, recent_activity }).success,
      ).toBe(false)
    }
    expect(
      workbenchSchema.safeParse({
        ...platform,
        recent_activity: [{ ...activity, target_type: 'member' }],
      }).success,
    ).toBe(false)
    expect(
      workbenchSchema.safeParse({
        ...workbench,
        show_activity: true,
        recent_activity: [{ ...activity, action: 'member.roles.replace' }],
      }).success,
    ).toBe(false)
  })

  it('工作台只在平台范围接受身份源动作和对应目标', () => {
    const activity = {
      id: 'event-1',
      action: 'identity_source.enable',
      result: 'success',
      target_type: 'identity_source',
      target_id: 'source-1',
      occurred_at: '2026-01-01T00:00:00Z',
      operation_id: 'operation-12345678',
    }
    const { organization_id: _organization, ...shared } = workbench
    for (const action of ['identity_source.enable', 'identity_source.disable']) {
      const recent_activity = [{ ...activity, action }]
      expect(
        workbenchSchema.safeParse({
          ...shared,
          scope: 'platform',
          show_activity: true,
          recent_activity,
        }).success,
      ).toBe(true)
      expect(
        workbenchSchema.safeParse({ ...workbench, show_activity: true, recent_activity }).success,
      ).toBe(false)
      expect(
        workbenchSchema.safeParse({
          ...shared,
          scope: 'platform',
          show_activity: true,
          recent_activity: [{ ...activity, action, target_type: 'account' }],
        }).success,
      ).toBe(false)
    }
  })

  it('拒绝其他组织的工作台及错误参数类型', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(workbench))
    const client = new KeyloClient(fetcher)
    await expect(client.getOrganizationWorkbench('other')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.replacePlatformParameter(
        'workbench.announcement_limit',
        { value: true, overridable: true },
        `"${'a'.repeat(64)}"`,
        'operation-12345678',
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
