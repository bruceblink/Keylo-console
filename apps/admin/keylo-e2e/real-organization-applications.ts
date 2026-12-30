import { access, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

type Application = { id: string; name: string; slug: string; kind: string; status: string }
type ApplicationPage = {
  items: Application[]
  pagination: { page: number; page_size: number; total: number; total_pages: number }
}

// 外部监测进程只处理隔离数据库的权限脚本。每次测试使用新的空目录。
async function signalPermission(action: 'revoke' | 'restore') {
  const directory = required('KEYLO_E2E_APPLICATIONS_SIGNAL_DIR')
  await rm(join(directory, `${action}.done`), { force: true })
  await writeFile(join(directory, `${action}.request`), '', { flag: 'wx', mode: 0o600 })
  const deadline = Date.now() + 30_000
  async function waitForDone(): Promise<void> {
    try {
      await access(join(directory, `${action}.done`))
    } catch {
      if (Date.now() >= deadline) {
        throw new Error('等待隔离数据库权限操作超时')
      }
      await delay(100)
      return waitForDone()
    }
  }
  await waitForDone()
}

function applicationPath(org: string) {
  return `/organizations/${encodeURIComponent(org)}/applications`
}

async function load(page: Page, org: string, action: () => Promise<void>) {
  const response = await responseFor(page, 'GET', applicationPath(org), action)
  requireStatus(response, 200)
  return readJson<ApplicationPage>(response)
}

async function visibleName(page: Page, name: string) {
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toBeVisible()
}

test('real organization applications directory and permission revocation', async ({
  browser,
  baseURL,
}) => {
  test.skip(!process.env.KEYLO_E2E_APPLICATIONS_SIGNAL_DIR, '需要隔离应用目录验收环境')
  test.setTimeout(180_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    const session = await page.request.get('/api/v1/session')
    requireStatus(session, 200)
    const current = await readJson<{ active_organization_id: string }>(session)
    const org = current.active_organization_id
    const first = await load(page, org, () =>
      page.goto('/organization/applications').then(() => undefined),
    )
    expect(first.pagination).toMatchObject({ page: 1, page_size: 20, total: 24, total_pages: 2 })
    await visibleName(page, 'Browser application 01')
    const second = await load(page, org, () => page.getByRole('button', { name: '下一页' }).click())
    expect(second.pagination.page).toBe(2)
    await visibleName(page, 'Browser application 24')
    await page.getByLabel('搜索应用名称或标识').fill('  BROWSER-APP-02  ')
    const filtered = await load(page, org, () =>
      page.getByRole('button', { name: '查询', exact: true }).click(),
    )
    expect(filtered.items.map((item) => item.slug)).toEqual(['browser-app-02'])
    await visibleName(page, 'Browser application 02')
    const empty = await load(page, org, () =>
      page
        .getByLabel('应用状态')
        .selectOption('archived')
        .then(() => undefined),
    )
    expect(empty.items).toEqual([])
    await expect(page.getByText('暂无组织应用。')).toBeVisible()
    await load(page, org, () => page.getByRole('button', { name: '清除筛选' }).click())
    await page.setViewportSize({ width: 320, height: 800 })
    await visibleName(page, 'Browser application 01')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.setViewportSize({ width: 1647, height: 900 })
    await selectBusinessOrganization(page, 'Browser applications secondary')
    const otherSession = await page.request.get('/api/v1/session')
    requireStatus(otherSession, 200)
    const other = await readJson<{ active_organization_id: string }>(otherSession)
    expect(other.active_organization_id).not.toBe(org)
    const secondary = await load(page, other.active_organization_id, () =>
      page.goto('/organization/applications').then(() => undefined),
    )
    expect(secondary.pagination.total).toBe(2)
    await visibleName(page, 'Browser secondary 01')
    await expect(page.getByText('Browser application 01', { exact: true })).toHaveCount(0)
    await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
    await load(page, org, () => page.goto('/organization/applications').then(() => undefined))
    await visibleName(page, 'Browser application 01')
    try {
      await signalPermission('revoke')
      const denied = await responseFor(page, 'GET', applicationPath(org), () =>
        page.getByRole('button', { name: '刷新数据' }).click(),
      )
      requireStatus(denied, 403)
      await expect(page.getByText('Browser application 01', { exact: true })).toHaveCount(0)
      await expect(page.getByText(/权限已变化|无权访问/).first()).toBeVisible()
    } finally {
      await signalPermission('restore')
    }
    await page.goto('/organization/applications')
    await visibleName(page, 'Browser application 01')
  })
})
