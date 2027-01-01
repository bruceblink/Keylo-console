import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type Request, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import { businessLogin, withBusinessPage } from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'
import { changePlatformPermission } from './real-platform-permission'

type Account = {
  id: string
  name: string
  user_class: 'internal_employee' | 'external_customer'
  status: 'active' | 'disabled'
}

const endpoint = '/api/v1/platform/accounts'

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function openAccounts(page: Page) {
  const response = await responseFor(page, 'GET', '/platform/accounts', () =>
    page.goto('/platform/accounts').then(() => undefined),
  )
  requireStatus(response, 200)
  await expect(page.getByRole('heading', { name: '全局账号', exact: true })).toBeVisible()
  return readJson<{ items: Account[]; pagination: { total: number } }>(response)
}

async function findPlatformAccount(page: Page) {
  const name = required('KEYLO_E2E_PLATFORM_USERNAME')
  const search = page.getByRole('searchbox', { name: '搜索账号' })
  await search.fill(name)
  const response = await responseFor(page, 'GET', '/platform/accounts', () => search.press('Enter'))
  requireStatus(response, 200)
  const { items } = await readJson<{ items: Account[] }>(response)
  const account = items.find((item) => item.name === name)
  if (!account) {
    throw new Error('未找到测试平台账号')
  }
  await expect(
    page.getByRole('button', { name: `查看账号详情 ${name}`, exact: true }),
  ).toBeVisible()
  return account
}

async function openAccount(page: Page, account: Account) {
  const trigger = page.getByRole('button', { name: `查看账号详情 ${account.name}`, exact: true })
  const response = await responseFor(
    page,
    'GET',
    `/platform/accounts/${encodeURIComponent(account.id)}`,
    () => trigger.press('Enter'),
  )
  requireStatus(response, 200)
  const data = await readJson<Account>(response)
  expect(Object.keys(data).sort()).toEqual(['id', 'name', 'status', 'user_class'])
  expect(
    data.id === account.id &&
      data.name === account.name &&
      data.status === account.status &&
      data.user_class === account.user_class,
  ).toBe(true)
  const drawer = page.getByRole('dialog', { name: '账号详情' })
  await expect(drawer.getByText(account.id, { exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: /编辑|停用|删除/ })).toHaveCount(0)
  return { drawer, trigger }
}

async function verifyRestricted(page: Page) {
  await businessLogin(page, 'admin')
  const nav = page.getByRole('navigation', { name: '管理导航' })
  await expect(nav.getByRole('link', { name: '全局账号' })).toHaveCount(0)
  let requests = 0
  const watch = (request: Request) => {
    if (new URL(request.url()).pathname.startsWith(endpoint)) {
      requests++
    }
  }
  page.on('request', watch)
  try {
    await page.goto('/platform/accounts')
    await expect(page.getByText('当前账号无权访问此页面。请联系组织管理员。')).toBeVisible()
    expect(requests).toBe(0)
    const denied = await page.request.get(endpoint)
    expect(denied.status()).toBe(403)
  } finally {
    page.off('request', watch)
  }
}

async function checkRevocation(page: Page, account: Account) {
  const { drawer } = await openAccount(page, account)
  const sessionBefore = await page.request.get('/api/v1/session')
  expect(sessionBefore.status()).toBe(200)
  const before = await readJson<{ user: { id: string } }>(sessionBefore)
  try {
    await changePlatformPermission('accounts', 'revoke')
    const denied = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === `${endpoint}/${encodeURIComponent(account.id)}` &&
        r.status() === 403,
    )
    const refreshed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/session')
    await drawer.getByRole('button', { name: '刷新详情' }).click()
    await Promise.all([denied, refreshed])
    await expect(drawer).toHaveCount(0)
    await expect(page.getByText(account.id, { exact: true })).toHaveCount(0)
    await expect(
      page.getByRole('navigation', { name: '管理导航' }).getByRole('link', { name: '全局账号' }),
    ).toHaveCount(0)
    expect((await page.request.get(endpoint)).status()).toBe(403)
    expect((await page.request.get(`${endpoint}/${encodeURIComponent(account.id)}`)).status()).toBe(
      403,
    )
    const session = await page.request.get('/api/v1/session')
    expect(session.status()).toBe(200)
    const after = await readJson<{ user: { id: string }; platform_permissions: string[] }>(session)
    expect(
      after.user.id === before.user.id &&
        !after.platform_permissions.includes('platform.accounts.read'),
    ).toBe(true)
    await changePlatformPermission('accounts', 'restore')
    await page.goto('/setup/account')
    const response = await responseFor(page, 'GET', '/session', () =>
      page.getByRole('button', { name: '刷新会话', exact: true }).click(),
    )
    requireStatus(response, 200)
    await openAccounts(page)
    await findPlatformAccount(page)
    await openAccount(page, account)
  } finally {
    await changePlatformPermission('accounts', 'restore')
  }
}

test('real platform accounts directory and permission recovery', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.KEYLO_E2E_PLATFORM_ACCOUNTS !== '1', '需要隔离库的平台账号测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, verifyRestricted)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await openAccounts(page)
    const account = await findPlatformAccount(page)
    expect(account.user_class).toBe('internal_employee')
    const reset = await responseFor(page, 'GET', '/platform/accounts', () =>
      page.getByRole('button', { name: '重置筛选' }).click(),
    )
    requireStatus(reset, 200)
    await page.setViewportSize({ width: 1647, height: 900 })
    await expect(page.getByRole('heading', { name: '全局账号', exact: true })).toBeVisible()
    await expect.poll(() => page.getByRole('table').locator('tbody tr').count()).toBeGreaterThan(1)
    await expect(
      page.getByRole('navigation', { name: '管理导航' }).getByRole('link', { name: '全局账号' }),
    ).toBeVisible()
    await capture(page, info, 'platform-accounts-desktop.png')
    await page.setViewportSize({ width: 320, height: 800 })
    await page.evaluate(() => window.scrollTo(0, 0))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await capture(page, info, 'platform-accounts-320.png')
    await page.setViewportSize({ width: 1647, height: 900 })
    await expect(
      page.getByRole('navigation', { name: '管理导航' }).getByRole('link', { name: '全局账号' }),
    ).toBeVisible()
    await findPlatformAccount(page)
    await checkRevocation(page, account)
  })
})
