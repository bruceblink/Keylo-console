import { expect, test as base, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { OrgContractServer, orgPath } from './org-contract-server'
import { finishStepUp, orgLogin } from './org-contract-ui'

const statuses = ['pending', 'sent', 'accepted', 'invalidated', 'expired', 'failed'] as const
const records = Array.from({ length: 21 }, (_, index) => ({
  id: `invite-${index}`,
  recipient: index === 0 ? 'literal%_@example.test' : `person${index}@example.test`,
  status: statuses[index % statuses.length]!,
  created_at: '2026-12-27T12:00:00Z',
  expires_at: '2026-12-28T12:00:00Z',
}))

const test = base.extend<{ orgApi: OrgContractServer }>({
  orgApi: async ({ page, baseURL }, use) => {
    const api = new OrgContractServer()
    api.override('GET', `${orgPath}/invitations`, (request) => {
      if (!api.permissions.includes('organization.invitations.create')) {
        return failure(403, 'permission_denied')
      }
      if (api.readFailure) {
        return failure(api.readFailure.status, api.readFailure.code)
      }
      const query = new URL(request.url()).searchParams
      const q = (query.get('q') ?? '').toLowerCase()
      const status = query.get('status')
      const pageNumber = Number(query.get('page') ?? 1)
      const size = Number(query.get('page_size') ?? 20)
      const items = records.filter(
        (item) => item.recipient.toLowerCase().includes(q) && (!status || item.status === status),
      )
      return {
        status: 200,
        json: {
          items: items.slice((pageNumber - 1) * size, pageNumber * size),
          pagination: {
            page: pageNumber,
            page_size: size,
            total: items.length,
            total_pages: Math.ceil(items.length / size),
          },
        },
      }
    })
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

async function openMembers(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByRole('heading', { name: '组织成员' })).toBeVisible()
}

function historyButton(page: Page) {
  return page.getByRole('button', { name: '我发出的邀请', exact: true })
}

function drawer(page: Page) {
  return page.getByRole('dialog', { name: '我发出的邀请' })
}

test('邀请记录按需读取，支持字面搜索、六态筛选、分页和重置', async ({ page, orgApi }) => {
  await openMembers(page)
  const read = () =>
    orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/invitations`).length
  expect(read()).toBe(0)
  await historyButton(page).focus()
  await page.keyboard.press('Enter')
  const sheet = drawer(page)
  await expect(sheet.getByText('literal%_@example.test')).toBeVisible()
  await expect.poll(read).toBeGreaterThan(0)
  await sheet.getByRole('button', { name: '下一页' }).click()
  await expect(sheet.getByText('person20@example.test')).toBeVisible()
  await sheet.getByLabel('搜索收件人邮箱').fill('%_')
  await sheet.getByRole('button', { name: '查询', exact: true }).click()
  await expect(sheet.getByText('literal%_@example.test')).toBeVisible()
  await expect(sheet.getByText('person20@example.test')).toHaveCount(0)
  await sheet.getByLabel('邀请状态').selectOption('accepted')
  await sheet.getByRole('button', { name: '查询', exact: true }).click()
  await expect(sheet.getByText('暂无符合条件的邀请。')).toBeVisible()
  await sheet.getByRole('button', { name: '重置筛选' }).click()
  await expect(sheet.getByText('literal%_@example.test')).toBeVisible()
  await expect(sheet.getByLabel('邀请状态').locator('option')).toHaveCount(7)
  await sheet.getByLabel('邀请状态').selectOption('failed')
  await sheet.getByRole('button', { name: '查询', exact: true }).click()
  await expect(sheet.getByRole('listitem').filter({ hasText: '发送失败' }).first()).toBeVisible()
  await sheet.getByRole('button', { name: '返回成员列表' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(historyButton(page)).toBeFocused()
  expect(orgApi.writes).toHaveLength(0)
})

test('重新邀请预填并核对后才发送，沿用复验和幂等并刷新记录', async ({ page, orgApi }) => {
  orgApi.stepUp = true
  await openMembers(page)
  await historyButton(page).click()
  const sheet = drawer(page)
  await expect(sheet.getByText('literal%_@example.test')).toBeVisible()
  const accepted = sheet.getByRole('listitem').filter({ hasText: 'person2@example.test' })
  await expect(accepted.getByRole('button', { name: '重新邀请' })).toHaveCount(0)
  await sheet
    .getByRole('listitem')
    .filter({ hasText: 'person1@example.test' })
    .getByRole('button', { name: '重新邀请' })
    .click()
  const invite = page.getByRole('dialog', { name: '邀请成员' })
  await expect(sheet).toHaveCount(0)
  await expect(invite.getByLabel('收件人邮箱')).toHaveValue('person1@example.test')
  await expect(invite.getByText(/重新邀请同一邮箱会使旧邀请失效/)).toBeVisible()
  expect(orgApi.writes).toHaveLength(0)
  await invite.getByRole('button', { name: '取消' }).click()
  await expect(sheet).toBeVisible()
  await sheet
    .getByRole('listitem')
    .filter({ hasText: 'person1@example.test' })
    .getByRole('button', { name: '重新邀请' })
    .click()
  const before = orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/invitations`).length
  await invite.getByRole('button', { name: '发送邀请' }).click()
  await finishStepUp(page)
  await expect(sheet).toBeVisible()
  await expect
    .poll(() => orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/invitations`).length)
    .toBeGreaterThan(before)
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[0]!.key).toBe(orgApi.writes[1]!.key)
  expect(orgApi.writes[1]!.proof).toBe('org-proof')
  expect(orgApi.writes[1]!.body).toEqual({ recipient: 'person1@example.test' })
})

test('读取失败可重试，撤权后清除记录且不再提供操作', async ({ page, orgApi }) => {
  orgApi.readFailure = { path: `${orgPath}/invitations`, status: 503, code: 'unavailable' }
  await openMembers(page)
  await historyButton(page).click()
  const sheet = drawer(page)
  await expect(sheet.getByRole('alert')).toBeVisible()
  orgApi.readFailure = undefined
  await sheet.getByRole('button', { name: '重试' }).click()
  await expect(sheet.getByText('literal%_@example.test')).toBeVisible()
  orgApi.permissions = ['organization.members.read']
  const denied = page.waitForResponse(
    (response) =>
      response.status() === 403 && new URL(response.url()).pathname.endsWith('/invitations'),
  )
  await sheet.getByRole('button', { name: '刷新' }).click()
  await denied
  await expect(sheet).toHaveCount(0)
  await expect(historyButton(page)).toHaveCount(0)
  await expect(page.getByText('literal%_@example.test')).toHaveCount(0)
  expect(orgApi.writes).toHaveLength(0)
})

test('只读成员无入口，窄屏、深色和英文可使用记录', async ({ page, orgApi }) => {
  orgApi.permissions = ['organization.members.read']
  await openMembers(page)
  await expect(historyButton(page)).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/invitations`)).toHaveLength(
    0,
  )
  orgApi.permissions.push('organization.invitations.create')
  await page.reload()
  await page.setViewportSize({ width: 320, height: 740 })
  await page.getByRole('button', { name: '切换到深色模式' }).click()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Invitations I sent' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Invitations I sent' }).getByText('literal%_@example.test'),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Invitations I sent' })).toBeFocused()
})
