import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  withBusinessPage,
} from './real-business-browser'
import { requireStatus } from './real-org-browser'

const path = '/api/v1/account/workspace-tabs'
type Tab = { path: string; pinned: boolean }
type Workspace = { tabs: Tab[] }

async function read(page: Page) {
  const response = await page.request.get(path)
  requireStatus(response, 200)
  return { data: await readJson<Workspace>(response), etag: response.headers()['etag'] }
}

async function restore(page: Page, original: Workspace) {
  const current = await read(page)
  if (JSON.stringify(current.data) === JSON.stringify(original)) {
    return
  }
  const session = await page.request.get('/api/v1/session')
  requireStatus(session, 200)
  const { csrf_token } = await readJson<{ csrf_token: string }>(session)
  const response = await page.request.put(path, {
    data: original,
    headers: {
      Origin: new URL(page.url()).origin,
      'X-CSRF-Token': csrf_token,
      'If-Match': current.etag!,
      'Idempotency-Key': randomUUID(),
    },
  })
  requireStatus(response, 200)
}

test('real workspace tabs persist pins and restore permitted pages', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    const original = (await read(page)).data
    try {
      await businessStep(page, '打开并固定个人页面', async () => {
        await page.goto('/setup/account')
        await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible()
        const tabs = page.getByRole('navigation', { name: '已打开的页面' })
        const pin = tabs.getByRole('button', { name: '固定页面 个人账户' })
        await expect(pin).toBeVisible()
        await expect
          .poll(async () =>
            (await read(page)).data.tabs.some((tab) => tab.path === '/setup/account'),
          )
          .toBe(true)
        await businessWrite(page, 'PUT', '/account/workspace-tabs', 200, () => pin.click())
        await expect(tabs.getByRole('button', { name: '取消固定页面 个人账户' })).toBeVisible()
        await expect
          .poll(async () => (await read(page)).data.tabs)
          .toContainEqual({
            path: '/setup/account',
            pinned: true,
          })
      })
      await businessStep(page, '刷新恢复固定页面', async () => {
        await page.reload()
        const tabs = page.getByRole('navigation', { name: '已打开的页面' })
        await expect(tabs.getByRole('button', { name: '取消固定页面 个人账户' })).toBeVisible()
        await expect(tabs.getByRole('button', { name: '关闭页面 个人账户' })).toHaveCount(0)
      })
      await businessStep(page, '取消固定并关闭页面', async () => {
        const tabs = page.getByRole('navigation', { name: '已打开的页面' })
        await businessWrite(page, 'PUT', '/account/workspace-tabs', 200, () =>
          tabs.getByRole('button', { name: '取消固定页面 个人账户' }).click(),
        )
        await businessWrite(page, 'PUT', '/account/workspace-tabs', 200, () =>
          tabs.getByRole('button', { name: '关闭页面 个人账户' }).click(),
        )
        await expect(tabs.getByRole('button', { name: '固定页面 个人账户' })).toHaveCount(0)
      })
    } finally {
      await restore(page, original)
    }
  })
})
