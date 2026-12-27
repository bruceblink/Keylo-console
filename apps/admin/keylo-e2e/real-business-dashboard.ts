import { expect, test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  createDictionary,
  openBusiness,
  selectBusinessOrganization,
  uniqueCode,
  withBusinessPage,
} from './real-business-browser'
import { operationId, requireStatus } from './real-org-browser'

type Counts = { total: number; success: number; failed: number; denied: number; system: number }
type Metrics = {
  scope: string
  organization_id: string
  range: string
  status: string
  basis: string
  coverage: string
  observed_at: string
  window_start: string
  previous_start: string
  current: Counts
  previous: Counts
  buckets: { start: string; end: string; current: Counts; previous: Counts }[]
}

async function checkTrendSummary(page: Page, data: Metrics) {
  const count = Math.max(...data.buckets.map((bucket) => bucket.current.total))
  expect(count).toBeGreaterThan(0)
  const first = data.buckets.find((bucket) => bucket.current.total === count)!
  const utc = (value: string) => value.slice(0, 19).replace('T', ' ')
  await expect(
    page.getByText(
      `本期单个时间段最多记录 ${count} 次管理操作，首次出现在 ${utc(first.start)} 至 ${utc(first.end)} UTC。`,
      { exact: true },
    ),
  ).toBeVisible()
}

async function openDashboard(page: Page, range: string, action: () => Promise<unknown>) {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        /^\/api\/v1\/organizations\/[^/]+\/dashboard\/metrics$/.test(url.pathname) &&
        url.searchParams.get('range') === range
      )
    }),
    action(),
  ])
  requireStatus(response, 200)
  const data = await readJson<Metrics>(response)
  expect(data.scope).toBe('organization')
  expect(data.organization_id).toBe(new URL(response.url()).pathname.split('/')[4])
  expect(data.range).toBe(range)
  expect(data.status).toBe('available')
  expect(data.basis).toBe('recorded_audit_events')
  expect(data.coverage).toBe('unknown')
  expect(data.current.total).toBe(data.current.success + data.current.failed + data.current.denied)
  expect(data.buckets.reduce((sum, bucket) => sum + bucket.current.total, 0)).toBe(
    data.current.total,
  )
  expect(data.buckets.reduce((sum, bucket) => sum + bucket.previous.total, 0)).toBe(
    data.previous.total,
  )
  expect(data.buckets[0].start).toBe(data.window_start)
  expect(data.buckets.at(-1)?.end).toBe(data.observed_at)
  return data
}

test('real business organization dashboard', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, 'Keylo E2E Admin Organization')
    const path = await openBusiness(page, 'organization', 'dictionaries', '字典管理')
    const created = await businessStep(page, '创建看板审计事件', () =>
      createDictionary(page, path, uniqueCode()),
    )
    const operation = operationId(created)
    const auditPath = path.replace(/\/dictionaries$/, '/audit-events')
    const audit = await page.request.get(`/api/v1${auditPath}`, {
      params: { operation_id: operation },
    })
    requireStatus(audit, 200)
    const events = await readJson<{
      items: { operation_id: string; action: string; result: string; occurred_at: string }[]
    }>(audit)
    expect(events.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operation_id: operation,
          action: 'dictionary.create',
          result: 'success',
        }),
      ]),
    )
    const initial = await openDashboard(page, '30d', () => page.goto('/setup/admin'))
    expect(initial.current.success).toBeGreaterThan(0)
    await checkTrendSummary(page, initial)
    expect(initial.buckets).toHaveLength(30)
    const event = events.items.find((item) => item.operation_id === operation)
    expect(event).toBeDefined()
    const occurred = Date.parse(event!.occurred_at)
    const bucket = initial.buckets.find(
      (item) => Date.parse(item.start) <= occurred && occurred < Date.parse(item.end),
    )
    expect(bucket?.current.success).toBeGreaterThan(0)
    await page.getByRole('heading', { name: '组织审计看板', exact: true }).waitFor()
    await expect(page.getByText('管理操作', { exact: true })).toBeVisible()
    const week = await openDashboard(page, '7d', async () => {
      const range = page.getByRole('button', { name: '7 天', exact: true })
      await range.focus()
      await range.press('Enter')
    })
    expect(week.buckets).toHaveLength(7)
    await checkTrendSummary(page, week)
    const quarter = await openDashboard(page, '13w', async () => {
      const range = page.getByRole('button', { name: '13 周', exact: true })
      await range.focus()
      await range.press('Space')
    })
    expect(quarter.buckets).toHaveLength(13)
    await checkTrendSummary(page, quarter)
    await page.getByText('查看数据表', { exact: true }).click()
    await expect(page.getByRole('columnheader', { name: '成功', exact: true })).toBeVisible()
    await expect(page.getByRole('columnheader', { name: '拒绝', exact: true })).toBeVisible()
    async function checkWidth(width: number) {
      await page.setViewportSize({ width, height: 900 })
      await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    }
    await checkWidth(1440)
    await checkWidth(1024)
    await checkWidth(768)
    await checkWidth(390)
    await checkWidth(320)
    await page.setViewportSize({ width: 1440, height: 900 })
    await businessStep(page, '切换看板深色主题', async () => {
      await expect(page.locator('html')).toHaveClass(/light/)
      await page.getByRole('button', { name: '切换到深色模式' }).click()
      await expect(page.locator('html')).toHaveClass(/dark/)
    })
    await businessStep(page, '切换看板英文并核对默认周期', async () => {
      await page.getByRole('button', { name: '切换语言' }).click()
      await page.getByRole('menuitem', { name: 'English', exact: true }).click()
      await page.locator('html[lang="en"]').waitFor()
      await expect(
        page.getByRole('heading', { name: 'Organization audit dashboard' }),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: '30 days', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
    await businessStep(page, '核对英文数据表并恢复浅色主题', async () => {
      await page.getByText('View data table', { exact: true }).click()
      await expect(page.getByRole('columnheader', { name: 'Denied', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Switch to light mode' }).click()
      await expect(page.locator('html')).toHaveClass(/light/)
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    await selectBusinessOrganization(page, 'Keylo E2E Admin Organization')
    let requests = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/dashboard/metrics')) {
        requests++
      }
    })
    const [workbench] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          /\/organizations\/[^/]+\/workbench$/.test(new URL(response.url()).pathname),
      ),
      page.goto('/setup/admin'),
    ])
    requireStatus(workbench, 200)
    await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
    await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toHaveCount(0)
    expect(requests).toBe(0)
  })
})
