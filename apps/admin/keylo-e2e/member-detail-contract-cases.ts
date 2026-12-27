import { expect, type Page } from '@playwright/test'

import { test } from './org-contract-cases'
import { orgPath } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const detailPath = `${orgPath}/members/member-one`
const detailName = '查看成员详情 Example member'

async function openMembers(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
}

function trigger(page: Page, name = detailName) {
  return page.getByRole('button', { name, exact: true })
}

test('member detail reads only the selected member without role permissions', async ({
  page,
  orgApi,
}) => {
  orgApi.permissions = ['organization.members.read']
  await openMembers(page)
  const button = trigger(page)
  await expect(button).toBeVisible()
  expect(orgApi.calls.some((call) => call === `GET /api/v1${detailPath}`)).toBe(false)
  await button.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog', { name: '成员详情' })
  await expect(drawer).toBeVisible()
  await expect(drawer.getByText('Example member', { exact: true })).toBeVisible()
  await expect(drawer.getByText('member-one', { exact: true })).toBeVisible()
  await expect(drawer.getByText('user-member', { exact: true })).toBeVisible()
  await expect(drawer.getByText('有效', { exact: true })).toBeVisible()
  const detailCalls = () =>
    orgApi.calls.filter((call) => call === `GET /api/v1${detailPath}`).length
  expect(detailCalls()).toBe(1)
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await expect.poll(detailCalls).toBe(2)
  expect(orgApi.calls.some((call) => /\/members\/[^/]+\/roles/.test(call))).toBe(false)
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(button).toBeFocused()
  expect(orgApi.writes).toHaveLength(0)
})

test('member detail handles missing and unavailable records without losing the list', async ({
  page,
  orgApi,
}) => {
  orgApi.readFailure = { path: detailPath, status: 404, code: 'not_found' }
  await openMembers(page)
  await trigger(page).click()
  const drawer = page.getByRole('dialog', { name: '成员详情' })
  await expect(drawer.getByText('成员已不可用，请刷新成员列表。')).toBeVisible()
  orgApi.readFailure = undefined
  await drawer.getByRole('button', { name: '刷新成员列表' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(trigger(page)).toBeVisible()
  orgApi.readFailure = { path: detailPath, status: 503, code: 'unavailable' }
  await trigger(page).click()
  await expect(drawer.getByRole('alert')).toBeVisible()
  orgApi.readFailure = undefined
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await expect(drawer.getByText('user-member', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
})

test('member detail clears data after permission revocation and can be reopened after recovery', async ({
  page,
  orgApi,
}) => {
  orgApi.permissions = ['organization.members.read']
  await openMembers(page)
  await trigger(page).click()
  const drawer = page.getByRole('dialog', { name: '成员详情' })
  await expect(drawer.getByText('user-member', { exact: true })).toBeVisible()
  orgApi.readFailure = { path: detailPath, status: 403, code: 'permission_denied' }
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${detailPath}` && response.status() === 403,
  )
  const session = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/session',
  )
  await drawer.getByRole('button', { name: '刷新详情' }).click()
  await Promise.all([denied, session])
  await expect(page.getByText('user-member', { exact: true })).toHaveCount(0)
  await expect(drawer).toHaveCount(0)
  orgApi.readFailure = undefined
  orgApi.permissions = ['organization.members.read']
  await page.goto('/organization/members')
  await trigger(page).click()
  await expect(drawer.getByText('user-member', { exact: true })).toBeVisible()
})

test('member detail cannot read another organization and clears on organization switch', async ({
  page,
  orgApi,
}) => {
  await openMembers(page)
  const foreign = await page.evaluate(async () => {
    const response = await fetch('/api/v1/organizations/org-second/members/member-one')
    return { status: response.status, body: await response.json() }
  })
  expect(foreign.status).toBe(404)
  expect(foreign.body.code).toBe('not_found')
  await trigger(page).click()
  await expect(page.getByRole('dialog').getByText('user-member', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/setup/account')
  await page.getByLabel('当前组织', { exact: true }).selectOption({ label: 'Second organization' })
  const [switchResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/v1/session/organization' &&
        response.request().method() === 'PUT',
    ),
    page.getByRole('button', { name: '切换组织' }).click(),
  ])
  expect(switchResponse.status()).toBe(200)
  await page.goto('/organization/members')
  await expect(page.getByText('user-member', { exact: true })).toHaveCount(0)
  await expect(trigger(page)).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call.includes('/org-second/members/'))).toHaveLength(1)
})

test('member detail supports pagination, narrow screens, language and theme', async ({
  page,
  orgApi,
}) => {
  orgApi.largeLists = true
  await openMembers(page)
  await page.getByRole('button', { name: '下一页' }).click()
  const button = trigger(page, '查看成员详情 Extra member 18')
  await expect(button).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  // 切换语言会重新挂载页面，分页回到第一页。
  await page.getByRole('button', { name: 'Next page' }).click()
  const translated = trigger(page, 'View member details for Extra member 18')
  await translated.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Member details' })
  await expect(drawer.getByText('user-extra-18', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.keyboard.press('Escape')
  await expect(translated).toBeFocused()
  await expect(page.locator('html')).toHaveClass(/dark/)
  expect(orgApi.writes).toHaveLength(0)
})
