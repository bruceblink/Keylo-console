import { expect } from '@playwright/test'

import { test } from './org-contract-cases'
import { orgLogin } from './org-contract-ui'

test('dashboard scope switches independently of the organization workbench', async ({
  page,
  orgApi,
}) => {
  orgApi.modules = ['organization-management', 'resources']
  orgApi.platformPermissions = ['platform.audit.read']
  await orgLogin(page)
  await page.goto('/setup/admin')
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  const scope = page.getByRole('group', { name: '审计范围' })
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
  await expect(page.getByRole('group', { name: '审计范围' })).toHaveCount(0)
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
  await page.getByRole('group', { name: '审计范围' }).getByRole('button', { name: '平台' }).click()
  await expect.poll(sessionReads).toBeGreaterThan(before)
  await expect(page.getByRole('heading', { name: '组织审计看板' })).toBeVisible()
  await expect(page.getByRole('group', { name: '审计范围' })).toHaveCount(0)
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
  await page.getByRole('group', { name: '审计范围' }).getByRole('button', { name: '平台' }).click()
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
