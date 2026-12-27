import { expect, test as base, type Page } from '@playwright/test'

import { InboxContractServer } from './inbox-contract-server'
import { orgLogin } from './org-contract-ui'

const test = base.extend<{ inboxApi: InboxContractServer }>({
  inboxApi: async ({ page, baseURL }, use) => {
    const api = new InboxContractServer()
    await api.attach(page, baseURL)
    await use(api)
    expect(api.unexpected).toEqual([])
  },
})

async function checkViewport(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  await expect(page.getByRole('dialog', { name: '消息详情' }).getByText('测试正文')).toBeVisible()
  await page.keyboard.press('Escape')
}

test('inbox filters, pagination and responsive details', async ({ page, inboxApi }) => {
  await orgLogin(page)
  await page.goto('/inbox')
  await expect(page.getByRole('heading', { name: '消息中心' })).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => inboxApi.queries.at(-1)?.get('page')).toBe('2')
  await page.getByRole('combobox', { name: '阅读状态' }).selectOption('unread')
  await page.getByRole('combobox', { name: '消息范围' }).selectOption('organization')
  await page.getByRole('combobox', { name: '星标状态' }).selectOption('false')
  const form = page.getByRole('form', { name: '搜索消息' })
  await form.getByLabel('搜索消息').fill('测试公告')
  await form.getByRole('button', { name: '搜索消息' }).click()
  await expect
    .poll(() => Object.fromEntries(inboxApi.queries.at(-1) ?? []))
    .toMatchObject({
      page: '1',
      page_size: '20',
      q: '测试公告',
      status: 'unread',
      scope: 'organization',
      starred: 'false',
    })
  await checkViewport(page, 1647)
  await checkViewport(page, 320)
  expect(inboxApi.writesToInbox).toHaveLength(0)
})

test('inbox conflict requires a fresh read before another write', async ({ page, inboxApi }) => {
  inboxApi.conflict = true
  await orgLogin(page)
  await page.goto('/inbox')
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await expect(drawer.getByRole('button', { name: '重新核对' })).toBeVisible()
  expect(inboxApi.writesToInbox).toHaveLength(1)
  await drawer.getByRole('button', { name: '重新核对' }).click()
  await drawer.getByRole('button', { name: '添加星标' }).click()
  await expect(drawer.getByRole('button', { name: '取消星标' })).toBeVisible()
  expect(inboxApi.writesToInbox).toHaveLength(2)
  expect(inboxApi.writesToInbox[1]?.key).not.toBe(inboxApi.writesToInbox[0]?.key)
  expect(inboxApi.writesToInbox[1]?.match).not.toBe(inboxApi.writesToInbox[0]?.match)
})

test('inbox unknown result queries the receipt without repeating the write', async ({
  page,
  inboxApi,
}) => {
  inboxApi.uncertain = true
  await orgLogin(page)
  await page.goto('/inbox')
  await page.getByRole('button', { name: '查看消息 测试公告' }).click()
  const drawer = page.getByRole('dialog', { name: '消息详情' })
  await drawer.getByRole('button', { name: '标为已读' }).click()
  await drawer.getByRole('button', { name: '查询结果' }).click()
  await expect(drawer.getByRole('button', { name: '标为未读' })).toBeVisible()
  expect(inboxApi.writesToInbox).toHaveLength(1)
  expect(inboxApi.receipts.every((key) => key === inboxApi.writesToInbox[0]?.key)).toBe(true)
})

test('inbox disabled resources hides the page without requesting messages', async ({
  page,
  inboxApi,
}) => {
  inboxApi.modules = ['organization-management']
  await orgLogin(page)
  await page.goto('/inbox')
  await expect(page.getByText('当前账号无法访问消息中心。')).toBeVisible()
  expect(inboxApi.queries).toHaveLength(0)
})

test('inbox is available without management permissions', async ({ page, inboxApi }) => {
  inboxApi.permissions = []
  await orgLogin(page)
  await page.goto('/inbox')
  await expect(page.getByRole('button', { name: '查看消息 测试公告' })).toBeVisible()
  expect(inboxApi.writesToInbox).toHaveLength(0)
})
