import { expect, test as base } from '@playwright/test'

import { failure } from './contract-server'
import { memberRole, OrgContractServer, orgPath } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const time = '2026-12-27T12:00:00Z'
const memberRecords = Array.from({ length: 31 }, (_, i) => ({
  id: `member-${i}`,
  user_id: `user-${i}`,
  name: i < 25 ? `Literal%_ member ${i}` : `Other member ${i}`,
  status: i < 23 ? 'disabled' : 'active',
}))
const roleRecords = Array.from({ length: 25 }, (_, i) => ({
  ...memberRole,
  id: `role-${i}`,
  name: `Literal%_ role ${i}`,
  status: i < 22 ? 'disabled' : 'active',
  owner_organization_id: 'org-first',
  grantable: i >= 22,
  removable: i >= 22,
  ...(i < 22 ? { restriction_reason: 'role_disabled' } : {}),
}))
const files = Array.from({ length: 24 }, (_, i) => ({
  id: `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
  name: `Literal%_ file ${i}.txt`,
  media_type: 'text/plain',
  size_bytes: 10,
  status: 'ready',
  created_at: time,
}))
const announcements = (scope: 'platform' | 'organization') =>
  Array.from({ length: 25 }, (_, i) => ({
    id: `announcement-${i}`,
    scope,
    title: `Literal%_ announcement ${i}`,
    body: 'Body',
    audience: 'all',
    starts_at: null,
    ends_at: null,
    status: i < 22 ? 'published' : 'draft',
    published_at: i < 22 ? time : null,
    updated_at: time,
  }))
const published = (scope: 'platform' | 'organization') =>
  announcements(scope)
    .slice(0, 22)
    .map(({ id, title, body, published_at, starts_at, ends_at }) => ({
      id,
      scope,
      title,
      body,
      published_at,
      starts_at,
      ends_at,
    }))
const parameters = [
  {
    key: 'workbench.welcome_message',
    value_type: 'string',
    value: 'Hello',
    default_value: '',
    overridable: true,
    overridden: false,
  },
  {
    key: 'workbench.announcement_limit',
    value_type: 'integer',
    value: 5,
    default_value: 5,
    overridable: true,
    overridden: false,
  },
  {
    key: 'workbench.show_activity',
    value_type: 'boolean',
    value: true,
    default_value: true,
    overridable: true,
    overridden: false,
  },
]

type Row = { name?: string; title?: string; key?: string; status?: string }
type Observation = { path: string; query: Record<string, string>; total: number }
type DirectoryFixture = {
  api: OrgContractServer
  observations: Observation[]
  fail: { next: boolean }
}

function installDirectory(api: OrgContractServer) {
  api.modules.push('resources')
  api.permissions.push(
    'organization.files.read',
    'organization.announcements.read',
    'organization.parameters.read',
  )
  api.platformPermissions.push('platform.announcements.read', 'platform.parameters.read')
  const observations: Observation[] = []
  const fail = { next: false }
  function register(path: string, records: Row[]) {
    api.override('GET', path, (request) => {
      if (path === `${orgPath}/members` && !api.permissions.includes('organization.members.read')) {
        return failure(403, 'permission_denied')
      }
      const query = new URL(request.url()).searchParams
      const q = (query.get('q') ?? '').toLowerCase()
      const status = query.get('status')
      const page = Number(query.get('page') ?? 1)
      const size = Number(query.get('page_size') ?? 20)
      const matching = records.filter(
        (item) =>
          (item.name ?? item.title ?? item.key ?? '').toLowerCase().includes(q) &&
          (!status || item.status === status),
      )
      observations.push({ path, query: Object.fromEntries(query), total: matching.length })
      if (fail.next) {
        fail.next = false
        return failure(503, 'unavailable')
      }
      return {
        status: 200,
        json: {
          items: matching.slice((page - 1) * size, page * size),
          pagination: {
            page,
            page_size: size,
            total: matching.length,
            total_pages: Math.ceil(matching.length / size),
          },
        },
      }
    })
  }
  register(`${orgPath}/members`, memberRecords)
  register(`${orgPath}/roles`, roleRecords)
  register(`${orgPath}/roles/${memberRole.id}/members`, memberRecords)
  api.override('GET', `${orgPath}/roles/${memberRole.id}`, () => ({
    status: 200,
    json: memberRole,
  }))
  register(`${orgPath}/files`, files)
  register(`${orgPath}/announcements`, announcements('organization'))
  register('/platform/announcements', announcements('platform'))
  register(`${orgPath}/published-announcements`, published('organization'))
  register('/published-announcements', published('platform'))
  register(`${orgPath}/parameters`, parameters)
  register('/platform/parameters', parameters)
  return { api, observations, fail }
}

const test = base.extend<{ directory: DirectoryFixture }>({
  directory: async ({ page, baseURL }, use) => {
    const api = new OrgContractServer()
    const fixture = installDirectory(api)
    await api.attach(page, baseURL)
    await use(fixture)
    expect(api.unexpected).toEqual([])
  },
})

test('目录筛选在窄屏深色英文下可用，撤权后清除结果', async ({ page, directory }) => {
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByText('Literal%_ member 0', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.setViewportSize({ width: 320, height: 800 })
  const search = page.getByRole('searchbox', { name: 'Search member usernames' })
  await expect(search).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await search.fill('Literal%_')
  await search.press('Enter')
  await expect.poll(() => directory.observations.at(-1)?.query.q).toBe('Literal%_')
  directory.api.permissions = []
  await search.fill('Other')
  await search.press('Enter')
  await expect(search).toHaveCount(0)
  await expect(page.getByText('Literal%_ member 0', { exact: true })).toHaveCount(0)
})

for (const target of [
  {
    url: '/organization/members',
    path: `${orgPath}/members`,
    label: '搜索成员用户名',
    status: 'disabled',
    total: 23,
  },
  {
    url: '/organization/members?organization_id=org-first&role_id=keylo-console-org-member',
    path: `${orgPath}/roles/${memberRole.id}/members`,
    label: '搜索成员用户名',
    status: 'disabled',
    total: 23,
  },
  {
    url: '/organization/roles',
    path: `${orgPath}/roles`,
    label: '搜索角色名称',
    status: 'disabled',
    total: 22,
  },
  { url: '/organization/files', path: `${orgPath}/files`, label: '搜索文件名', total: 24 },
  {
    url: '/announcement-management',
    path: `${orgPath}/announcements`,
    label: '搜索公告标题',
    status: 'published',
    total: 22,
  },
  {
    url: '/announcement-management/platform',
    path: '/platform/announcements',
    label: '搜索公告标题',
    status: 'published',
    total: 22,
  },
  {
    url: '/inbox/announcements',
    path: `${orgPath}/published-announcements`,
    label: '搜索公告标题',
    total: 22,
  },
] as const) {
  test(`目录查询和分页 ${target.path}`, async ({ page, directory }) => {
    await orgLogin(page)
    await page.goto(target.url)
    const search = page.getByRole('searchbox', { name: target.label })
    await expect(search).toBeVisible()
    const last = () => directory.observations.filter((item) => item.path === target.path).at(-1)
    await expect.poll(() => last()?.query).toEqual({ page: '1', page_size: '20' })
    if ('status' in target && target.status) {
      await page.getByRole('combobox', { name: '状态', exact: true }).selectOption(target.status)
    }
    const count = directory.observations.length
    await search.fill('  Literal%_  ')
    expect(directory.observations).toHaveLength(count)
    await search.press('Enter')
    await expect
      .poll(() => last()?.query)
      .toEqual({
        q: 'Literal%_',
        ...('status' in target ? { status: target.status } : {}),
        page: '1',
        page_size: '20',
      })
    expect(last()?.total).toBe(target.total)
    await page.getByRole('button', { name: '下一页' }).click()
    await expect.poll(() => last()?.query.page).toBe('2')
    directory.fail.next = true
    await search.fill('missing')
    await search.press('Enter')
    await expect(page.getByRole('alert')).toBeVisible()
    expect(last()?.query.page).toBe('1')
    await expect(search).toHaveValue('missing')
    await page.getByRole('button', { name: '重试' }).click()
    await expect.poll(() => last()?.total).toBe(0)
    await page.getByRole('button', { name: '清除筛选' }).click()
    await expect.poll(() => last()?.query).toEqual({ page: '1', page_size: '20' })
    expect(directory.api.writes).toHaveLength(0)
  })
}

for (const target of [
  { url: '/parameters', path: `${orgPath}/parameters` },
  { url: '/parameters/platform', path: '/platform/parameters' },
] as const) {
  test(`预设参数名称与技术键查询 ${target.path}`, async ({ page, directory }) => {
    await orgLogin(page)
    await page.goto(target.url)
    const search = page.getByRole('searchbox', { name: '搜索参数键' })
    await expect(page.getByText('工作台欢迎语')).toBeVisible()
    await expect(page.getByText('workbench.welcome_message')).toBeVisible()
    await search.fill('  show_activity  ')
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(page.getByText('workbench.show_activity')).toBeVisible()
    await expect(page.getByText('workbench.welcome_message')).toHaveCount(0)
    expect(directory.observations.at(-1)).toEqual({
      path: target.path,
      query: { q: 'show_activity', page: '1', page_size: '20' },
      total: 1,
    })
    await search.fill('😀'.repeat(101))
    await search.press('Enter')
    await expect(page.getByRole('alert')).toBeVisible()
  })
}
