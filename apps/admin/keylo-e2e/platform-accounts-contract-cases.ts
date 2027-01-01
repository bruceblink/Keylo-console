import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag } from './org-contract-server'
import { type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const path = '/platform/accounts'
const accounts = Array.from({ length: 23 }, (_, index) => ({
  id: `user-${index + 1}`,
  name: `Account ${index + 1}`,
  user_class: index % 2 ? 'external_customer' : 'internal_employee',
  status: index % 2 ? 'disabled' : 'active',
}))

export function accountButton(page: Page, name = 'Account 1') {
  return page.getByRole('button', { name: `查看账号详情 ${name}`, exact: true })
}

export function installAccounts(api: OrgContractServer) {
  api.modules = ['organization-management', 'resources']
  api.platformPermissions = ['platform.accounts.read']
  const queries: string[] = []
  let failureStatus: number | undefined
  const denied = () =>
    failure(failureStatus ?? 403, failureStatus === 503 ? 'unavailable' : 'permission_denied')
  api.override('GET', path, (request) => {
    const url = new URL(request.url())
    queries.push(url.search)
    if (!api.platformPermissions.includes('platform.accounts.read') || failureStatus) {
      if (failureStatus === 403) {
        api.platformPermissions = []
      }
      return denied()
    }
    const q = url.searchParams.get('q')?.toLowerCase()
    const status = url.searchParams.get('status')
    const userClass = url.searchParams.get('user_class')
    const filtered = accounts.filter(
      (account) =>
        (!q || account.id === q || account.name.toLowerCase().includes(q)) &&
        (!status || account.status === status) &&
        (!userClass || account.user_class === userClass),
    )
    const page = Number(url.searchParams.get('page') ?? 1)
    const pageSize = Number(url.searchParams.get('page_size') ?? 20)
    return {
      status: 200,
      json: {
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        pagination: {
          page,
          page_size: pageSize,
          total: filtered.length,
          total_pages: Math.ceil(filtered.length / pageSize),
        },
      },
    }
  })
  for (const account of accounts) {
    api.override('GET', `${path}/${account.id}`, () => {
      if (!api.platformPermissions.includes('platform.accounts.read') || failureStatus) {
        if (failureStatus === 403) {
          api.platformPermissions = []
        }
        return denied()
      }
      return { status: 200, json: account, headers: { ETag: etag } }
    })
  }
  return {
    queries,
    fail: (status?: number) => {
      failureStatus = status
    },
  }
}

async function checkWidth(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const table = page.getByRole('table').first()
  await expect(table).toBeVisible()
  expect(
    await table.evaluate((element) => {
      const cell = element.querySelector('th:nth-child(2)')
      const panel = element.closest('section')?.getBoundingClientRect()
      const main = element.closest('main')
      if (!cell || !panel || !main) {
        return false
      }
      const style = getComputedStyle(cell)
      return (
        Number.parseFloat(style.borderInlineStartWidth) > 0 &&
        Math.abs(
          main.getBoundingClientRect().right -
            Number.parseFloat(getComputedStyle(main).paddingRight) -
            panel.right,
        ) <= 1
      )
    }),
  ).toBe(true)
}

test('platform accounts list filters paginate and fit narrow and wide windows', async ({
  page,
  orgApi,
}) => {
  const { queries } = installAccounts(orgApi)
  await orgLogin(page)
  await page
    .getByRole('navigation', { name: '管理导航' })
    .getByRole('link', { name: '全局账号' })
    .click()
  await expect(page.getByRole('heading', { name: '全局账号' })).toBeVisible()
  await expect(accountButton(page)).toBeVisible()
  await checkWidth(page, 1647)
  await checkWidth(page, 320)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(accountButton(page, 'Account 21')).toBeVisible()
  await page.getByRole('searchbox', { name: '搜索账号' }).fill('Account 2')
  await page.getByRole('searchbox', { name: '搜索账号' }).press('Enter')
  await expect(accountButton(page, 'Account 2')).toBeVisible()
  await page.getByRole('combobox', { name: '账号状态' }).selectOption('disabled')
  await expect(accountButton(page, 'Account 2')).toBeVisible()
  await page.getByRole('combobox', { name: '账号类别' }).selectOption('internal_employee')
  await expect(page.getByText('没有符合条件的账号。')).toBeVisible()
  expect(queries.at(-1)).toContain('status=disabled')
  expect(queries.at(-1)).toContain('user_class=internal_employee')
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect(accountButton(page)).toBeVisible()
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Global accounts', exact: true })).toBeVisible()
  const translated = page.getByRole('button', {
    name: 'View account details for Account 1',
    exact: true,
  })
  await translated.focus()
  await translated.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Account details' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(translated).toBeFocused()
  expect(orgApi.writes).toHaveLength(0)
})

test('platform accounts detail handles errors and permission recovery', async ({
  page,
  orgApi,
}) => {
  const { fail } = installAccounts(orgApi)
  await orgLogin(page)
  await page.goto(path)
  const trigger = accountButton(page)
  await expect(trigger).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/user-1`)).toHaveLength(0)
  await trigger.focus()
  await trigger.press('Enter')
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  await expect(drawer.getByText('user-1', { exact: true })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${path}/user-1`)).toHaveLength(1)
  fail(503)
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await expect(drawer.getByRole('alert')).toBeVisible()
  fail()
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await expect(drawer.getByText('user-1', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(drawer.getByText('user-1', { exact: true })).toBeVisible()
  fail(403)
  const denied = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/accounts/user-1') && r.status() === 403,
  )
  const session = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/session')
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await Promise.all([denied, session])
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText('user-1', { exact: true })).toHaveCount(0)
  fail()
  orgApi.platformPermissions = ['platform.accounts.read']
  await page.goto('/setup/account')
  await page.getByRole('button', { name: '刷新会话' }).click()
  await page.goto(path)
  await accountButton(page).click()
  await expect(drawer.getByText('user-1', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
})

test('platform accounts is hidden and direct access is denied without platform permission', async ({
  page,
  orgApi,
}) => {
  installAccounts(orgApi)
  orgApi.platformPermissions = []
  await orgLogin(page)
  await expect(
    page.getByRole('navigation', { name: '管理导航' }).getByRole('link', { name: '全局账号' }),
  ).toHaveCount(0)
  await page.goto(path)
  await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
  expect(orgApi.calls.some((call) => call.includes('/api/v1/platform/accounts'))).toBe(false)
})
