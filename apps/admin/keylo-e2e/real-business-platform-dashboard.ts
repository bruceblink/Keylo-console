import { expect, test, type Page, type Request } from '@playwright/test'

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

const organization = 'Keylo E2E Admin Organization'
type Scope = 'platform' | 'organization'
type Range = '7d' | '30d' | '13w'
type Counts = { total: number; success: number; failed: number; denied: number; system: number }
type Metrics = {
  scope: Scope
  organization_id?: string
  range: Range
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

function metricsPath(scope: Scope, org: string) {
  return scope === 'platform'
    ? '/api/v1/platform/dashboard/metrics'
    : `/api/v1/organizations/${org}/dashboard/metrics`
}

export async function readDashboard(
  page: Page,
  scope: Scope,
  org: string,
  range: Range,
  action: () => Promise<unknown>,
) {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === metricsPath(scope, org) &&
        url.searchParams.get('range') === range
      )
    }),
    action(),
  ])
  requireStatus(response, 200)
  const data = await readJson<Metrics>(response)
  expect(data.scope).toBe(scope)
  expect(data.organization_id).toBe(scope === 'organization' ? org : undefined)
  expect(data.range).toBe(range)
  expect(data.status).toBe('available')
  expect(data.basis).toBe('recorded_audit_events')
  expect(data.coverage).toBe('unknown')
  expect(data.buckets).toHaveLength(range === '7d' ? 7 : range === '30d' ? 30 : 13)
  expect(data.buckets[0].start).toBe(data.window_start)
  expect(data.buckets.at(-1)?.end).toBe(data.observed_at)
  for (const key of ['total', 'success', 'failed', 'denied', 'system'] as const) {
    expect(data.buckets.reduce((sum, item) => sum + item.current[key], 0)).toBe(data.current[key])
    expect(data.buckets.reduce((sum, item) => sum + item.previous[key], 0)).toBe(data.previous[key])
  }
  expect(data.current.total).toBe(data.current.success + data.current.failed + data.current.denied)
  if (scope === 'platform') {
    expect(data.current.denied).toBe(0)
    expect(data.current.system).toBe(0)
  }
  return data
}

async function selectedOrg(page: Page) {
  await selectBusinessOrganization(page, organization)
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function switchScope(page: Page, scope: Scope, org: string, range: Range = '30d') {
  return readDashboard(page, scope, org, range, async () => {
    const button = page.getByRole('button', {
      name: scope === 'platform' ? '平台' : '组织',
      exact: true,
    })
    await button.focus()
    await button.press('Enter')
  })
}

async function openDefault(page: Page, org: string) {
  let platformRequests = 0
  const watch = (request: Request) => {
    if (new URL(request.url()).pathname === metricsPath('platform', org)) {
      platformRequests++
    }
  }
  page.on('request', watch)
  try {
    const data = await readDashboard(page, 'organization', org, '30d', () =>
      page.goto('/setup/admin'),
    )
    await page.getByRole('heading', { name: '组织审计看板', exact: true }).waitFor()
    await expect(page.getByRole('button', { name: '30 天', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(platformRequests).toBe(0)
    return data
  } finally {
    page.off('request', watch)
  }
}

type AuditItem = { operation_id: string; action: string; result: string }
async function auditFor(page: Page, path: string, id: string) {
  const response = await page.request.get(`/api/v1${path}/audit-events`, {
    params: { operation_id: id },
  })
  expect(response.status()).toBe(200)
  return (await readJson<{ items: AuditItem[] }>(response)).items
}

async function verifyIsolation(page: Page, org: string, scope: Scope, id: string) {
  const orgPath = `/organizations/${org}`
  const owner = scope === 'platform' ? '/platform' : orgPath
  const other = scope === 'platform' ? orgPath : '/platform'
  expect(await auditFor(page, owner, id)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ operation_id: id, action: 'dictionary.create', result: 'success' }),
    ]),
  )
  expect(await auditFor(page, other, id)).toEqual([])
}

async function createAudit(page: Page, scope: Scope) {
  const path = await openBusiness(page, scope, 'dictionaries', '字典管理')
  const response = await createDictionary(page, path, uniqueCode())
  return operationId(response)
}

async function checkPlatformTable(page: Page) {
  await page.getByText('查看数据表', { exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '成功', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '失败', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '拒绝', exact: true })).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: '系统操作', exact: true })).toHaveCount(0)
  await expect(page.getByText('拒绝', { exact: true })).toHaveCount(0)
  await expect(page.getByText('系统操作', { exact: true })).toHaveCount(0)
}

// 空状态要求隔离库尚无平台审计事件。先读取实际基线，已有记录时明确跳过。
test('real business platform audit dashboard empty', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  let empty = false
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const org = await selectedOrg(page)
    await openDefault(page, org)
    const baseline = await switchScope(page, 'platform', org)
    empty = baseline.current.total === 0 && baseline.previous.total === 0
    if (empty) {
      await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toBeVisible()
      await checkPlatformTable(page)
      const rows = page
        .getByRole('table')
        .getByRole('row')
        .filter({ has: page.getByRole('cell') })
      await expect(rows).toHaveCount(30)
      await expect(
        page.getByRole('table').getByRole('cell').filter({ hasNotText: /^0$/ }),
      ).toHaveCount(0)
    }
  })
  test.skip(!empty, '平台已有审计记录。空状态需要尚无平台审计事件的隔离库。')
})

test('real business platform audit dashboard', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const org = await selectedOrg(page)
    await businessStep(page, '核对组织默认和平台看板', async () => {
      await openDefault(page, org)
      await switchScope(page, 'platform', org)
      await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toBeVisible()
      await checkPlatformTable(page)
      await readDashboard(page, 'platform', org, '7d', async () => {
        const range = page.getByRole('button', { name: '7 天', exact: true })
        await range.focus()
        await range.press('Enter')
      })
      await readDashboard(page, 'platform', org, '13w', async () => {
        const range = page.getByRole('button', { name: '13 周', exact: true })
        await range.focus()
        await range.press('Space')
      })
      const invalid = await page.request.get(`${metricsPath('platform', org)}?range=invalid`)
      const duplicate = await page.request.get(`${metricsPath('platform', org)}?range=7d&range=30d`)
      expect(invalid.status()).toBe(400)
      expect(duplicate.status()).toBe(400)
      await switchScope(page, 'organization', org, '13w')
      await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: '13 周', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await page.setViewportSize({ width: 320, height: 740 })
      await switchScope(page, 'platform', org, '13w')
      await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: '13 周', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
      await switchScope(page, 'organization', org, '13w')
      await page.setViewportSize({ width: 1280, height: 800 })
    })
    await businessStep(page, '核对平台审计增量和组织隔离', async () => {
      const beforeOrg = await openDefault(page, org)
      const beforePlatform = await switchScope(page, 'platform', org)
      const id = await createAudit(page, 'platform')
      await verifyIsolation(page, org, 'platform', id)
      const afterOrg = await openDefault(page, org)
      const afterPlatform = await switchScope(page, 'platform', org)
      expect(afterPlatform.current.success).toBeGreaterThan(beforePlatform.current.success)
      const count = Math.max(...afterPlatform.buckets.map((bucket) => bucket.current.total))
      const first = afterPlatform.buckets.find((bucket) => bucket.current.total === count)!
      const utc = (value: string) => value.slice(0, 19).replace('T', ' ')
      await expect(
        page.getByText(
          `本期单个时间段最多记录 ${count} 次管理操作，首次出现在 ${utc(first.start)} 至 ${utc(first.end)} UTC。`,
          { exact: true },
        ),
      ).toBeVisible()
      // 独占的隔离测试环境中，期间没有其他组织审计写入。
      expect(afterOrg.current).toEqual(beforeOrg.current)
    })
    await businessStep(page, '核对组织审计增量和平台隔离', async () => {
      const beforeOrg = await openDefault(page, org)
      const beforePlatform = await switchScope(page, 'platform', org)
      const id = await createAudit(page, 'organization')
      await verifyIsolation(page, org, 'organization', id)
      const afterOrg = await openDefault(page, org)
      const afterPlatform = await switchScope(page, 'platform', org)
      expect(afterOrg.current.success).toBeGreaterThan(beforeOrg.current.success)
      // 独占的隔离测试环境中，期间没有其他平台审计写入。
      expect(afterPlatform.current).toEqual(beforePlatform.current)
    })
  })
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    const org = await selectedOrg(page)
    let requests = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/dashboard/metrics')) {
        requests++
      }
    })
    await page.goto('/setup/admin')
    await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
    await expect(page.getByRole('heading', { name: '平台审计看板', exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '组织审计看板', exact: true })).toHaveCount(0)
    expect(requests).toBe(0)
    const platform = await page.request.get(metricsPath('platform', org), {
      params: { range: '30d' },
    })
    const organization = await page.request.get(metricsPath('organization', org), {
      params: { range: '30d' },
    })
    expect(platform.status()).toBe(403)
    expect(organization.status()).toBe(403)
  })
})
