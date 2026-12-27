import { expect, test, type Browser, type Page, type Request } from '@playwright/test'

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
import { readLimit, setLimit } from './real-business-parameters'
import { operationId, requireStatus, responseFor } from './real-org-browser'

const organization = 'Keylo E2E Admin Organization'
type Scope = 'platform' | 'organization'
type Range = '7d' | '30d' | '13w'
type Module = 'dictionaries' | 'parameters'
type Event = { id: string; action: string; module: string; result: string; occurred_at: string }
type Insights = {
  scope: Scope
  organization_id?: string
  range: Range
  status: string
  basis: string
  coverage: string
  observed_at: string
  window_start: string
  previous_start: string
  management_users: { current: number; previous: number }
  modules: { total: number; top: { module: string; count: number }[] }
  recent: Event[]
}
type Audit = {
  id: string
  actor_id: string
  operation_id: string
  action: string
  result: string
  occurred_at: string
}

function insightPath(scope: Scope, org: string) {
  return scope === 'platform'
    ? '/api/v1/platform/dashboard/insights'
    : `/api/v1/organizations/${org}/dashboard/insights`
}

function micros(value: string) {
  const match = /^(.*?)(?:\.(\d{1,6}))?Z$/.exec(value)
  if (!match) {
    throw new Error('审计时间格式无效')
  }
  return BigInt(Date.parse(`${match[1]}Z`)) * 1000n + BigInt((match[2] || '').padEnd(6, '0'))
}

async function readInsights(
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
        url.pathname === insightPath(scope, org) &&
        url.searchParams.get('range') === range
      )
    }),
    action(),
  ])
  requireStatus(response, 200)
  const data = await readJson<Insights>(response)
  expect(data.scope).toBe(scope)
  expect(data.organization_id).toBe(scope === 'organization' ? org : undefined)
  expect(data.range).toBe(range)
  expect(data.status).toBe('available')
  expect(data.basis).toBe('recorded_audit_events')
  expect(data.coverage).toBe('unknown')
  expect(data.management_users.current).toBeLessThanOrEqual(data.modules.total)
  expect(data.recent.length).toBeLessThanOrEqual(10)
  const top = data.modules.top
  expect(top.length).toBeLessThanOrEqual(5)
  expect(new Set(top.map((item) => item.module)).size).toBe(top.length)
  const sum = top.reduce((total, item) => total + item.count, 0)
  expect(sum).toBeLessThanOrEqual(data.modules.total)
  if (top.length < 5) {
    expect(sum).toBe(data.modules.total)
  }
  top.forEach((item, index) => {
    expect(item.count).toBeGreaterThan(0)
    if (index > 0) {
      const previous = top[index - 1]
      expect(
        previous.count > item.count ||
          (previous.count === item.count && previous.module < item.module),
      ).toBe(true)
    }
  })
  data.recent.forEach((event, index) => {
    const time = micros(event.occurred_at)
    expect(time >= micros(data.window_start) && time < micros(data.observed_at)).toBe(true)
    if (index > 0) {
      const previous = data.recent[index - 1]
      const previousTime = micros(previous.occurred_at)
      expect(previousTime > time || (previousTime === time && previous.id > event.id)).toBe(true)
    }
  })
  return data
}

async function selectOrg(page: Page) {
  await selectBusinessOrganization(page, organization)
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function switchScope(page: Page, scope: Scope, org: string, range: Range = '30d') {
  return readInsights(page, scope, org, range, async () => {
    const button = page.getByRole('button', {
      name: scope === 'platform' ? '平台' : '组织',
      exact: true,
    })
    await button.focus()
    await button.press('Enter')
  })
}

async function openDefault(page: Page, org: string) {
  const data = await readInsights(page, 'organization', org, '30d', () => page.goto('/setup/admin'))
  await expect(page.getByRole('button', { name: '30 天', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  return data
}

function expectEmpty(data: Insights) {
  expect(data.management_users).toEqual({ current: 0, previous: 0 })
  expect(data.modules).toEqual({ total: 0, top: [] })
  expect(data.recent).toEqual([])
}

async function checkEmptyPanel(page: Page) {
  await expect(page.getByRole('heading', { name: '管理操作用户', exact: true })).toBeVisible()
  await expect(page.getByText('本期暂无已记录的操作。', { exact: true })).toBeVisible()
  await expect(page.getByText('本期暂无已记录的关键动态。', { exact: true })).toBeVisible()
  const users = page.getByRole('heading', { name: '管理操作用户', exact: true }).locator('..')
  await expect(users.locator('dd')).toHaveText(['0', '0'])
}

async function auditFor(page: Page, org: string, scope: Scope, operation: string) {
  const path = scope === 'platform' ? '/platform' : `/organizations/${org}`
  const response = await page.request.get(`/api/v1${path}/audit-events`, {
    params: { operation_id: operation },
  })
  expect(response.status()).toBe(200)
  return (await readJson<{ items: Audit[] }>(response)).items
}

async function createAudit(page: Page, org: string, scope: Scope, auditor: Page = page) {
  const path = await openBusiness(page, scope, 'dictionaries', '字典管理')
  const response = await createDictionary(page, path, uniqueCode())
  const operation = operationId(response)
  const events = await auditFor(auditor, org, scope, operation)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({
    operation_id: operation,
    action: 'dictionary.create',
    result: 'success',
  })
  const other = scope === 'platform' ? 'organization' : 'platform'
  expect(await auditFor(auditor, org, other, operation)).toEqual([])
  return events[0]
}

async function checkPanel(page: Page, data: Insights) {
  const users = page.getByRole('heading', { name: '管理操作用户', exact: true }).locator('..')
  await expect(users.locator('dd')).toHaveText([
    String(data.management_users.current),
    String(data.management_users.previous),
  ])
  const ranking = page.getByRole('heading', { name: '热门模块 Top 5', exact: true }).locator('..')
  await expect(
    ranking.getByText(`按本期已记录的管理操作数量排序。总计 ${data.modules.total}。`, {
      exact: true,
    }),
  ).toBeVisible()
  const labels: Record<Module, string> = { dictionaries: '字典', parameters: '参数' }
  const items = ranking.getByRole('listitem')
  await expect(items).toHaveCount(data.modules.top.length)
  await Promise.all(
    data.modules.top.map(async (item, index) => {
      if (!(item.module in labels)) {
        throw new Error('隔离测试出现意外模块')
      }
      const label = labels[item.module as Module]
      const percent = new Intl.NumberFormat('zh-CN', {
        style: 'percent',
        maximumFractionDigits: 1,
      }).format(item.count / data.modules.total)
      await expect(items.nth(index)).toContainText(label)
      await expect(items.nth(index)).toContainText(`${item.count} · ${percent}`)
    }),
  )
  const recent = page
    .getByRole('heading', { name: '关键动态', exact: true })
    .locator('..')
    .locator('..')
  await expect
    .poll(() =>
      recent
        .locator('time')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime'))),
    )
    .toEqual(data.recent.map((item) => item.occurred_at))
}

async function checkAuditLink(page: Page, org: string, scope: Scope, event: Audit) {
  const link = page.getByRole('link', { name: '查看审计记录', exact: true })
  const path =
    scope === 'platform' ? '/platform/audit-events' : `/organizations/${org}/audit-events`
  const response = await responseFor(page, 'GET', path, () => link.click())
  requireStatus(response, 200)
  await page.waitForURL(
    (url) => url.pathname === (scope === 'platform' ? '/platform/audit' : '/organization/audit'),
  )
  await page.getByLabel('操作 ID', { exact: true }).fill(event.operation_id)
  const [filtered] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === `/api/v1${path}` &&
        url.searchParams.get('operation_id') === event.operation_id
      )
    }),
    page.getByRole('button', { name: '查询', exact: true }).click(),
  ])
  requireStatus(filtered, 200)
  const row = page.getByRole('row').filter({ hasText: 'dictionary.create' })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await expect(
    page.getByRole('dialog').getByText(event.operation_id, { exact: true }),
  ).toBeVisible()
}

async function checkMemberAccess(browser: Browser, baseURL: string | undefined) {
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    const org = await selectOrg(page)
    let requests = 0
    const watch = (request: Request) => {
      if (new URL(request.url()).pathname.endsWith('/dashboard/insights')) {
        requests++
      }
    }
    page.on('request', watch)
    try {
      await page.goto('/setup/admin')
      await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
      await expect(page.getByRole('heading', { name: '管理操作用户', exact: true })).toHaveCount(0)
      expect(requests).toBe(0)
      const platform = await page.request.get(`${insightPath('platform', org)}?range=30d`)
      const organization = await page.request.get(`${insightPath('organization', org)}?range=30d`)
      expect(platform.status()).toBe(403)
      expect(organization.status()).toBe(403)
    } finally {
      page.off('request', watch)
    }
  })
}

// 必须独立运行在尚无业务审计写入的隔离库。两个组织管理员使用不同的具名账号。
test('real dashboard insights', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const org = await selectOrg(page)
    await businessStep(page, '核对两个范围的空态和周期切换', async () => {
      expectEmpty(await openDefault(page, org))
      await checkEmptyPanel(page)
      expectEmpty(await switchScope(page, 'platform', org))
      await checkEmptyPanel(page)
      await readInsights(page, 'platform', org, '7d', async () => {
        const range = page.getByRole('button', { name: '7 天', exact: true })
        await range.focus()
        await range.press('Enter')
      })
      await page.setViewportSize({ width: 320, height: 740 })
      await switchScope(page, 'organization', org, '7d')
      await expect(page.getByRole('button', { name: '7 天', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await switchScope(page, 'platform', org, '7d')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
      await page.setViewportSize({ width: 1280, height: 800 })
    })
    if (!baseURL) {
      throw new Error('缺少本机测试站点')
    }
    await withBusinessPage(browser, baseURL, async (admin) => {
      await businessLogin(admin, 'admin')
      expect(await selectOrg(admin)).toBe(org)
      const original = await readLimit(page, 'platform')
      const platformEvent = await createAudit(page, org, 'platform')
      const beforeParameter = await openDefault(page, org)
      expectEmpty(beforeParameter)
      const platformOnly = await switchScope(page, 'platform', org)
      expect(platformOnly.management_users.current).toBe(1)
      expect(platformOnly.modules).toEqual({
        total: 1,
        top: [{ module: 'dictionaries', count: 1 }],
      })
      expect(platformOnly.recent.map((event) => event.id)).toEqual([platformEvent.id])
      let changed = false
      try {
        await setLimit(page, 'platform', original.value === 1 ? 2 : 1, original.overridable)
        changed = true
        const orgBefore = await openDefault(page, org)
        expectEmpty(orgBefore)
        const platform = await switchScope(page, 'platform', org)
        expect(platform.management_users.current).toBe(1)
        expect(platform.modules).toEqual({
          total: 2,
          top: [
            { module: 'dictionaries', count: 1 },
            { module: 'parameters', count: 1 },
          ],
        })
        await checkPanel(page, platform)
        expect(platform.recent.map((event) => event.action)).toEqual([
          'parameter.replace',
          'dictionary.create',
        ])
        await checkAuditLink(page, org, 'platform', platformEvent)

        const first = await createAudit(page, org, 'organization')
        const orgFirst = await openDefault(page, org)
        expect(orgFirst.management_users.current).toBe(1)
        expect(orgFirst.modules.total).toBe(1)
        const platformAfterFirst = await switchScope(page, 'platform', org)
        expect(platformAfterFirst.management_users).toEqual(platform.management_users)
        expect(platformAfterFirst.modules).toEqual(platform.modules)
        const second = await createAudit(admin, org, 'organization', page)
        const third = await createAudit(admin, org, 'organization', page)
        expect(first.actor_id).not.toBe(second.actor_id)
        expect(second.actor_id).toBe(third.actor_id)
        const orgFinal = await openDefault(page, org)
        expect(orgFinal.management_users).toEqual({ current: 2, previous: 0 })
        expect(orgFinal.modules).toEqual({ total: 3, top: [{ module: 'dictionaries', count: 3 }] })
        expect(orgFinal.recent.map((event) => event.id)).toEqual([third.id, second.id, first.id])
        await checkPanel(page, orgFinal)
        await checkAuditLink(page, org, 'organization', third)
        const platformFinal = await readInsights(page, 'platform', org, '30d', async () => {
          await openDefault(page, org)
          const button = page.getByRole('button', { name: '平台', exact: true })
          await button.click()
        })
        expect(platformFinal.management_users).toEqual(platform.management_users)
        expect(platformFinal.modules).toEqual(platform.modules)
      } finally {
        if (changed) {
          await setLimit(page, 'platform', original.value, original.overridable)
        }
      }
    })
  })
  await checkMemberAccess(browser, baseURL)
})
