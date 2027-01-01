import { expect } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

const path = '/platform/workload-identities'
const permission = 'platform.workload_identities.read'
const bindings = Array.from({ length: 21 }, (_, index) => ({
  id: `binding-${index + 1}`,
  principal_id: `principal-${index + 1}`,
  principal_type: index % 2 ? 'service' : 'device',
  trust_domain: 'example.test',
  workload_path: `/workload/${index + 1}`,
  status: index === 20 ? 'revoked' : index === 19 ? 'disabled' : 'active',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}))

test('platform workload identities require permission and clear stale bindings', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.accounts.read']
  orgApi.override('GET', path, (request) => {
    if (!orgApi.platformPermissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    const query = new URL(request.url()).searchParams
    const status = query.get('status')
    const items = bindings.filter((binding) => !status || binding.status === status)
    const current = Number(query.get('page'))
    const size = Number(query.get('page_size'))
    return {
      status: 200,
      json: {
        items: items.slice((current - 1) * size, current * size),
        pagination: {
          page: current,
          page_size: size,
          total: items.length,
          total_pages: Math.ceil(items.length / size),
        },
      },
    }
  })
  await orgLogin(page)
  const navigation = page.getByRole('navigation', { name: '管理导航' })
  const link = navigation.getByRole('link', { name: '证书与身份', exact: true })
  await expect(link).toHaveCount(0)
  await page.goto('/platform/certificates/workload-identities')
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  expect(orgApi.calls.some((call) => call.includes(`/api/v1${path}`))).toBe(false)

  orgApi.platformPermissions.push(permission)
  await page.reload()
  await expect(page.getByRole('heading', { name: '平台工作负载身份', exact: true })).toBeVisible()
  const first = page.getByRole('cell', { name: 'principal-1', exact: true })
  const last = page.getByRole('cell', { name: 'principal-21', exact: true })
  await expect(first).toBeVisible()
  await page.setViewportSize({ width: 320, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '下一页' }).press('Enter')
  const region = page.getByRole('region', { name: '平台工作负载身份' })
  const table = region.getByRole('table')
  await expect(table.getByRole('columnheader')).toHaveCount(7)
  const narrowRecord = table.getByRole('row').filter({ hasText: 'principal-21' })
  await expect(narrowRecord).toBeVisible()
  await expect(narrowRecord.getByRole('cell')).toHaveCount(7)
  await expect(narrowRecord.getByText('已撤销', { exact: true })).toBeVisible()
  await expect(narrowRecord.getByText('/workload/21', { exact: true })).toBeVisible()
  await expect(narrowRecord.getByText('example.test', { exact: true })).toBeVisible()
  const end = narrowRecord.getByRole('cell').last()
  await region.focus()
  await region.press('ArrowRight')
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  await region.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
  })
  await expect(end.getByText('2026-01-01 00:00:00', { exact: true })).toBeInViewport()
  await expect(end.getByText('2027-01-01 00:00:00', { exact: true })).toBeInViewport()
  expect(await region.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
  expect(
    await page.locator('main').evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true)
  const filtered = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === `/api/v1${path}` && url.searchParams.get('status') === 'revoked'
  })
  const status = page.getByRole('combobox', { name: '状态', exact: true })
  await status.selectOption('revoked')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  expect(new URL((await filtered).url()).searchParams.get('page')).toBe('1')
  await expect(narrowRecord).toBeVisible()
  await expect(first).toHaveCount(0)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(last).toBeVisible()
  orgApi.platformPermissions = ['platform.accounts.read']
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${path}` && response.status() === 403,
  )
  const session = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/session',
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await Promise.all([denied, session])
  await expect(last).toHaveCount(0)
  await expect(link).toHaveCount(0)
  await expect(navigation.getByRole('link', { name: '全局账号' })).toBeVisible()

  orgApi.platformPermissions.push(permission)
  await page.getByRole('button', { name: '刷新会话' }).press('Enter')
  await expect(page.getByRole('cell', { name: 'principal-1', exact: true })).toBeVisible()
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', '/platform/certificates/workload-identities')
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Platform workload identities' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})

test('platform workload identities show empty and retry states', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = [permission]
  let unavailable = true
  orgApi.override('GET', path, () =>
    unavailable
      ? failure(503, 'unavailable')
      : {
          status: 200,
          json: {
            items: [],
            pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
          },
        },
  )
  await orgLogin(page)
  await page.goto('/platform/certificates/workload-identities')
  const retry = page.getByRole('button', { name: '重试', exact: true })
  await expect(retry).toBeVisible()
  unavailable = false
  await retry.press('Enter')
  await expect(page.getByText('没有符合条件的工作负载身份绑定。')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})
