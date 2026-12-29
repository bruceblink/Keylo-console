import { expect, type Request } from '@playwright/test'

import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

test('health diagnostics shows scoped inbox counts and clears them after permission changes', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read', 'platform.announcements.read']
  let organizationDelivery = true
  const delivery = {
    basis: 'inbox_recipient_records',
    window_start: '2026-12-20T12:00:00Z',
    recorded_publications: 2,
    recipient_records: 7,
  }
  const common = {
    observed_at: '2026-12-27T12:00:00Z',
    webhook_delivery: 'unavailable',
  }
  orgApi.override('GET', '/organizations/org-first/dashboard/health', () => ({
    status: 200,
    json: {
      ...common,
      scope: 'organization',
      organization_id: 'org-first',
      members: { active: 3, total: 4, activation_rate: 0.75 },
      notification_reach: organizationDelivery ? delivery : 'unavailable',
    },
  }))
  orgApi.override('GET', '/platform/dashboard/health', () => ({
    status: 200,
    json: {
      ...common,
      scope: 'platform',
      database: 'ready',
      cache: 'disabled',
      notification_reach: { ...delivery, recorded_publications: 0, recipient_records: 0 },
    },
  }))
  await orgLogin(page)
  await page.getByText('健康诊断', { exact: true }).click()
  const inbox = page.getByRole('region', { name: '近 7 天站内通知写入' })
  await expect(inbox.getByText('7', { exact: true })).toBeVisible()
  const webhook = page
    .locator('dl > div')
    .filter({ has: page.getByText('回调交付', { exact: true }) })
  await expect(webhook.getByText('不可用', { exact: true })).toBeVisible()
  organizationDelivery = false
  await page.getByRole('button', { name: '刷新诊断', exact: true }).click()
  await expect(inbox.getByText('不可用', { exact: true })).toBeVisible()
  await expect(inbox.getByText('7', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: '平台', exact: true }).click()
  await expect(inbox.getByText('近 7 天没有已记录的公告发布。')).toBeVisible()
  await expect(inbox.getByText('0', { exact: true })).toHaveCount(2)
  await expect(inbox.getByText('7', { exact: true })).toHaveCount(0)
})

// 两个时间段各有两条成功记录，验证并列峰值选择较早的时间段。
function trendMetrics(request: Request) {
  const url = new URL(request.url())
  const range = url.searchParams.get('range') ?? '30d'
  const scope = url.pathname.includes('/platform/') ? 'platform' : 'organization'
  const days = range === '7d' ? 7 : range === '13w' ? 91 : 30
  const width = (range === '13w' ? 7 : 1) * 86_400_000
  const end = Date.parse('2026-12-27T12:00:00Z')
  const start = end - days * 86_400_000
  const iso = (value: number) => new Date(value).toISOString()
  const counts = (total: number) => ({ total, success: total, failed: 0, denied: 0, system: 0 })
  const size = (days * 86_400_000) / width
  const peaks = range === '30d' ? [13, 16, 25, 28] : [2, 5]
  return {
    status: 200,
    json: {
      scope,
      ...(scope === 'organization' ? { organization_id: 'org-first' } : {}),
      range,
      status: 'available',
      basis: 'recorded_audit_events',
      coverage: 'unknown',
      observed_at: iso(end),
      window_start: iso(start),
      previous_start: iso(start - days * 86_400_000),
      current: counts(peaks.length * 2),
      previous: counts(0),
      buckets: Array.from({ length: size }, (_, index) => ({
        start: iso(start + index * width),
        end: iso(start + (index + 1) * width),
        current: counts(peaks.includes(index) ? 2 : 0),
        previous: counts(0),
      })),
    },
  }
}

test('dashboard trend summary identifies the first tied peak in both scopes and languages', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  orgApi.override('GET', '/organizations/org-first/dashboard/metrics', trendMetrics)
  orgApi.override('GET', '/platform/dashboard/metrics', trendMetrics)
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(
    page.getByText(
      '本期单个时间段最多记录 2 次管理操作，首次出现在 2026-12-10 12:00:00 至 2026-12-11 12:00:00 UTC。',
      { exact: true },
    ),
  ).toBeVisible()
  const week = page.getByRole('button', { name: '7 天', exact: true })
  await week.focus()
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        url.pathname === '/api/v1/organizations/org-first/dashboard/metrics' &&
        url.searchParams.get('range') === '7d'
      )
    }),
    week.press('Enter'),
  ])
  expect(response.status()).toBe(200)
  await expect(week).toHaveAttribute('aria-pressed', 'true')
  const peak =
    '本期单个时间段最多记录 2 次管理操作，首次出现在 2026-12-22 12:00:00 至 2026-12-23 12:00:00 UTC。'
  await expect(page.getByText(peak, { exact: true })).toBeVisible()
  const platform = page
    .getByRole('group', { name: '看板范围' })
    .getByRole('button', { name: '平台' })
  await platform.focus()
  await platform.press('Enter')
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect(page.getByText(peak, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Organization audit dashboard' })).toBeVisible()
  await expect(page.getByRole('button', { name: '30 days', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(
    page.getByText(
      'The highest number of management operations in one interval was 2, first recorded from 2026-12-10 12:00:00 to 2026-12-11 12:00:00 UTC.',
      { exact: true },
    ),
  ).toBeVisible()
  const englishPlatform = page
    .getByRole('group', { name: 'Dashboard scope' })
    .getByRole('button', { name: 'Platform' })
  await englishPlatform.focus()
  await englishPlatform.press('Enter')
  const englishWeek = page.getByRole('button', { name: '7 days', exact: true })
  await englishWeek.focus()
  await englishWeek.press('Space')
  await expect(englishWeek).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByText(
      'The highest number of management operations in one interval was 2, first recorded from 2026-12-22 12:00:00 to 2026-12-23 12:00:00 UTC.',
      { exact: true },
    ),
  ).toBeVisible()
  const table = page.getByText('View data table', { exact: true })
  await table.focus()
  await table.press('Enter')
  await expect(page.getByRole('columnheader', { name: 'Successful', exact: true })).toBeVisible()
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(7)
})

test('dashboard scope switches independently of the organization workbench', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  const scope = page.getByRole('group', { name: '看板范围' })
  await expect(scope.getByRole('button', { name: '组织' })).toHaveAttribute('aria-pressed', 'true')
  await scope.getByRole('button', { name: '平台' }).click()
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect.poll(() => orgApi.reads.includes('/platform/dashboard/metrics?range=30d')).toBe(true)
  await expect(page.getByText('拒绝', { exact: true })).toHaveCount(0)
  await scope.getByRole('button', { name: '组织' }).click()
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  expect(orgApi.reads).toContain('/organizations/org-first/workbench')
  expect(orgApi.reads).not.toContain('/platform/workbench')
})

test('platform audit permission alone opens platform dashboard', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.permissions = []
  orgApi.platformPermissions = ['platform.audit.read']
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect.poll(() => orgApi.reads.includes('/platform/dashboard/metrics?range=30d')).toBe(true)
  expect(orgApi.reads.some((path) => path.startsWith('/organizations/org-first/dashboard/'))).toBe(
    false,
  )
  await expect(page.getByRole('group', { name: '看板范围' })).toHaveCount(0)
})

test('revoked platform dashboard permission returns to organization without another request', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  orgApi.revokePlatformDashboard = true
  await orgLogin(page)
  const sessionReads = () => orgApi.calls.filter((call) => call === 'GET /api/v1/session').length
  const before = sessionReads()
  await page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click()
  await expect.poll(sessionReads).toBeGreaterThan(before)
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  await expect(page.getByRole('group', { name: '看板范围' })).toHaveCount(0)
  await page.getByRole('button', { name: '7 天', exact: true }).click()
  await expect
    .poll(() => orgApi.reads.includes('/organizations/org-first/dashboard/metrics?range=7d'))
    .toBe(true)
  expect(
    orgApi.reads.filter((path) => path.startsWith('/platform/dashboard/metrics')),
  ).toHaveLength(1)
})

test('no audit permissions and disabled resources do not request dashboards', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.permissions = []
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /审计看板/ })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.includes('/dashboard/metrics'))).toBe(false)
})

test('disabled resource module does not request platform or organization metrics', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management']
  orgApi.platformPermissions = ['platform.audit.read']
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /审计看板/ })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.includes('/dashboard/metrics'))).toBe(false)
})

test('switching scope discards a pending organization dashboard response', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/organizations/org-first/dashboard/metrics?*', async (route) => {
    await delayed
    try {
      await route.fulfill({ status: 403, json: { code: 'permission_denied' } })
    } catch (error) {
      if (!route.request().failure()) {
        throw error
      }
    }
  })
  await orgLogin(page)
  const pending = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/organizations/org-first/dashboard/metrics'),
  )
  await page.goto('/setup/admin')
  await pending
  await page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click()
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect(page.getByText('管理操作', { exact: true })).toBeVisible()
  release()
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
})

test('changing the active organization clears the previous dashboard', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  orgApi.override('GET', '/organizations/org-second/workbench', () => ({
    status: 200,
    json: {
      scope: 'organization',
      organization_id: 'org-second',
      welcome_message: '',
      announcement_limit: 5,
      show_activity: false,
      counts: {},
      announcements: [],
      recent_activity: [],
    },
  }))
  await orgLogin(page)
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  await page.getByRole('link', { name: '个人账户', exact: true }).first().click()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.startsWith('/organizations/org-second/dashboard/'))).toBe(
    false,
  )
})

test('audit insights follow scope and period and show localized recorded activity', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  orgApi.insightsSample = true
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '管理操作用户' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '热门模块 Top 5' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '关键动态' })).toBeVisible()
  await expect(page.getByText('创建字典 · 字典', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/organization/audit',
  )
  await page.getByRole('button', { name: '7 天', exact: true }).click()
  await expect
    .poll(() => orgApi.reads.includes('/organizations/org-first/dashboard/insights?range=7d'))
    .toBe(true)
  await page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/platform/audit',
  )
  await expect.poll(() => orgApi.reads.includes('/platform/dashboard/insights?range=7d')).toBe(true)
  await page.getByRole('button', { name: '切换语言' }).click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Management users' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Key activity' })).toBeVisible()
})

test('audit insights show recorded zero and respect missing permissions', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.permissions = []
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '关键动态' })).toHaveCount(0)
  expect(orgApi.reads.some((path) => path.includes('/dashboard/insights'))).toBe(false)
})

test('module links require access to the matching scoped page', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.insightsSample = true
  orgApi.permissions = ['organization.audit.read']
  orgApi.platformPermissions = ['platform.audit.read', 'platform.dictionaries.read']
  await orgLogin(page)
  await page.goto('/setup/admin')
  const ranking = page.getByRole('heading', { name: '热门模块 Top 5' }).locator('..')
  await expect(ranking.getByText('字典', { exact: true })).toBeVisible()
  await expect(ranking.getByRole('link', { name: '字典' })).toHaveCount(0)
  await page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click()
  await expect(ranking.getByRole('link', { name: '字典' })).toHaveAttribute(
    'href',
    '/platform/dictionaries',
  )
  await expect(ranking.getByRole('link', { name: '公告' })).toHaveCount(0)
  orgApi.permissions = ['organization.audit.read', 'organization.dictionaries.read']
  await page.reload()
  await expect(ranking.getByRole('link', { name: '字典' })).toHaveAttribute(
    'href',
    '/organization/dictionaries',
  )
})

test('empty audit insights can open the scoped audit list', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByText('本期暂无已记录的操作。')).toBeVisible()
  await expect(page.getByText('本期暂无已记录的关键动态。')).toBeVisible()
  await page.getByRole('link', { name: '查看审计记录' }).click()
  await expect(page).toHaveURL(/\/organization\/audit$/)
})

for (const status of [429, 503]) {
  test(`audit insights recover from ${status} without hiding the metrics`, async ({
    page,
    orgApi,
  }) => {
    orgApi.modules = ['organization-management', 'resources']
    orgApi.readFailure = {
      path: '/organizations/org-first/dashboard/insights',
      status,
      code: status === 429 ? 'rate_limited' : 'unavailable',
    }
    await orgLogin(page)
    await page.goto('/setup/admin')
    await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
    await expect(page.getByRole('alert')).toBeVisible()
    const retry = page.getByRole('button', { name: '重试', exact: true })
    if (status === 429) {
      await expect(retry).toBeDisabled()
    }
    await expect(retry).toBeEnabled()
    orgApi.readFailure = undefined
    await retry.click()
    await expect(page.getByRole('heading', { name: '管理操作用户' })).toBeVisible()
  })
}

test('late organization insights cannot replace platform activity', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/organizations/org-first/dashboard/insights?*', async (route) => {
    await delayed
    try {
      await route.fulfill({ status: 403, json: { code: 'permission_denied' } })
    } catch (error) {
      if (!route.request().failure()) {
        throw error
      }
    }
  })
  await orgLogin(page)
  const pending = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/organizations/org-first/dashboard/insights'),
  )
  await page.goto('/setup/admin')
  await pending
  await page.getByRole('group', { name: '看板范围' }).getByRole('button', { name: '平台' }).click()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/platform/audit',
  )
  release()
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/platform/audit',
  )
})

for (const scope of ['organization', 'platform'] as const) {
  test(`denied ${scope} insights leave metrics available until session refresh`, async ({
    page,
    orgApi,
  }) => {
    orgApi.modules = ['organization-management', 'resources']
    orgApi.platformPermissions = ['platform.audit.read']
    const path =
      scope === 'organization'
        ? '/organizations/org-first/dashboard/insights'
        : '/platform/dashboard/insights'
    let denied = true
    let requests = 0
    await page.route(`**/api/v1${path}?*`, async (route) => {
      requests += 1
      if (denied) {
        await route.fulfill({
          status: scope === 'organization' ? 403 : 404,
          json: { code: 'permission_denied', message: '', request_id: 'test-request' },
        })
      } else {
        await route.fallback()
      }
    })
    await orgLogin(page)
    const scopeGroup = page.getByRole('group', { name: '看板范围' })
    const selectScope = async (name: string) => {
      await scopeGroup.getByRole('button', { name, exact: true }).click()
    }
    if (scope === 'platform') {
      await selectScope('平台')
    }
    await expect.poll(() => requests).toBeGreaterThan(0)
    const title = scope === 'organization' ? '组织审计看板' : '平台审计看板'
    if (scope === 'platform') {
      await expect(scopeGroup).toBeVisible()
      await selectScope('平台')
    }
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByText('管理操作', { exact: true })).toBeVisible()
    await expect(page.getByText('审计详情暂不可用。')).toBeVisible()
    // 开发模式会取消并重启首次查询。拒绝后切换周期和范围不得再次请求。
    const deniedRequests = requests
    await page.getByRole('button', { name: '7 天', exact: true }).click()
    await expect(page.getByText('管理操作', { exact: true })).toBeVisible()
    await selectScope(scope === 'organization' ? '平台' : '组织')
    await expect(page.getByRole('heading', { name: /审计看板/ })).toBeVisible()
    await selectScope(scope === 'organization' ? '组织' : '平台')
    await expect(page.getByText('审计详情暂不可用。')).toBeVisible()
    expect(requests).toBe(deniedRequests)
    denied = false
    await page
      .getByText('审计详情暂不可用。')
      .locator('..')
      .getByRole('button', {
        name: '刷新会话',
        exact: true,
      })
      .click()
    await expect(page.getByRole('heading', { name: '管理操作用户' })).toBeVisible()
    expect(requests).toBeGreaterThan(deniedRequests)
  })
}

test('audit insights show their own time window and counting basis', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.insightsObservedOffset = 60_000
  await orgLogin(page)
  await page.goto('/setup/admin')
  const window = page.getByText('详情统计窗口', { exact: false }).locator('..')
  await expect(window.locator('time').nth(1)).toHaveAttribute(
    'datetime',
    '2026-12-27T12:01:00.000Z',
  )
  await expect(page.getByText(/窗口可能与趋势图不同/)).toBeVisible()
  await expect(page.getByText(/模块统计不含接受邀请事件/)).toBeVisible()
  await expect(page.getByText(/管理操作用户仅统计可识别的非系统管理操作/)).toBeVisible()
  await expect(page.getByText('管理操作', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '管理操作用户' })).toBeVisible()
})

test('revoked organization audit permission closes insights and metrics', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.readFailure = {
    path: '/organizations/org-first/dashboard/insights',
    status: 403,
    code: 'permission_denied',
  }
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/organizations/org-first/dashboard/insights') &&
      response.status() === 403,
  )
  await orgLogin(page)
  await denied
  await expect(page.getByRole('link', { name: '组织审计', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '管理操作用户' })).toHaveCount(0)
  const calls = orgApi.calls.filter((call) => call.includes('/dashboard/'))
  await page.getByRole('button', { name: '刷新会话', exact: true }).click()
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call.includes('/dashboard/'))).toEqual(calls)
})

test('switching organization ignores a pending insights denial', async ({ page, orgApi }) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  orgApi.override('GET', '/organizations/org-second/workbench', () => ({
    status: 200,
    json: {
      scope: 'organization',
      organization_id: 'org-second',
      welcome_message: '',
      announcement_limit: 5,
      show_activity: false,
      counts: {},
      announcements: [],
      recent_activity: [],
    },
  }))
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/organizations/org-first/dashboard/insights?*', async (route) => {
    await delayed
    try {
      await route.fulfill({ status: 403, json: { code: 'permission_denied' } })
    } catch (error) {
      if (!route.request().failure()) {
        throw error
      }
    }
  })
  const pending = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith('/organizations/org-first/dashboard/insights'),
  )
  await orgLogin(page)
  await pending
  await page.getByRole('link', { name: '个人账户', exact: true }).first().click()
  await page.getByLabel('当前组织').selectOption('org-second')
  await page.getByRole('button', { name: '切换组织' }).click()
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '平台审计看板' })).toBeVisible()
  release()
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '查看审计记录' })).toHaveAttribute(
    'href',
    '/platform/audit',
  )
})
