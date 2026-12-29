import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const path = '/platform/identity-sources'
const permission = 'platform.identity_sources.read'
const sources = Array.from({ length: 23 }, (_, index) => ({
  id: `identity-${index + 1}`,
  name: `source-${index + 1}`,
  display_name: index === 0 || index === 20 ? `test%_ ${index + 1}` : `Provider ${index + 1}`,
  source_type: index === 20 ? 'oidc_upstream' : 'oauth2',
  active: index !== 20,
}))

test('platform identity sources search, paginate and filter the read-only list', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = [permission]
  const queries: URLSearchParams[] = []
  orgApi.override('GET', path, (request) => {
    const parameters = new URL(request.url()).searchParams
    queries.push(parameters)
    const q = parameters.get('q')?.toLowerCase()
    const status = parameters.get('status')
    const filtered = sources.filter(
      (source) =>
        (!q || source.name.includes(q) || source.display_name.toLowerCase().includes(q)) &&
        (!status || source.active === (status === 'active')),
    )
    const current = Number(parameters.get('page'))
    const size = Number(parameters.get('page_size'))
    return {
      status: 200,
      json: {
        items: filtered.slice((current - 1) * size, current * size),
        pagination: {
          page: current,
          page_size: size,
          total: filtered.length,
          total_pages: Math.ceil(filtered.length / size),
        },
      },
    }
  })
  await orgLogin(page)
  await page
    .getByRole('navigation', { name: '管理导航' })
    .getByRole('link', { name: '平台身份源' })
    .click()
  await expect(page.getByRole('heading', { name: '平台身份源', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'source-1', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByRole('cell', { name: 'source-21', exact: true })).toBeVisible()
  const search = page.getByRole('textbox', { name: '按名称或显示名称搜索' })
  await search.fill('  TEST%_  ')
  await search.press('Enter')
  await expect(page.getByRole('cell', { name: 'source-1', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'source-21', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'source-22', exact: true })).toHaveCount(0)
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('disabled')
  await expect(page.getByRole('cell', { name: '上游 OIDC', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'source-1', exact: true })).toHaveCount(0)
  expect(Object.fromEntries(queries.at(-1)!)).toEqual({
    page: '1',
    page_size: '20',
    q: 'TEST%_',
    status: 'disabled',
  })
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect(page.getByRole('cell', { name: 'source-1', exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})

test('platform identity sources require their own permission and clear rows after revocation', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.accounts.read']
  orgApi.override('GET', path, () => {
    if (!orgApi.platformPermissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    return {
      status: 200,
      json: {
        items: [sources[0]],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
      },
    }
  })
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const link = navigation.getByRole('link', { name: '平台身份源' })
  await expect(link).toHaveCount(0)
  await page.goto(path)
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  expect(orgApi.calls.filter((call) => call.includes(`/api/v1${path}`))).toHaveLength(0)

  orgApi.platformPermissions.push(permission)
  await page.reload()
  const row = page.getByRole('cell', { name: 'source-1', exact: true })
  await expect(row).toBeVisible()
  orgApi.platformPermissions = ['platform.accounts.read']
  const denied = page.waitForResponse(
    (reply) => new URL(reply.url()).pathname === `/api/v1${path}` && reply.status() === 403,
  )
  const session = page.waitForResponse(
    (reply) => new URL(reply.url()).pathname === '/api/v1/session',
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await Promise.all([denied, session])
  await expect(row).toHaveCount(0)
  await expect(link).toHaveCount(0)
  await expect(navigation.getByRole('link', { name: '全局账号' })).toBeVisible()
})
