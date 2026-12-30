import { m } from '@/paraglide/messages.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { DashboardHealthPanel } from './dashboard-health'
import { dashboardHealthSchema, platformDashboardHealthSchema } from './dashboard-health-contracts'
import { AuditDashboard } from './organization-dashboard'
import { keyloQueries, useKeylo } from './store'

const organizationId = 'test-organization'
const session: Session = {
  user: { id: 'test-user', name: 'Test user' },
  organizations: [{ id: organizationId, name: '测试组织' }],
  active_organization_id: organizationId,
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'test-csrf',
}

const health = dashboardHealthSchema.parse({
  scope: 'organization',
  organization_id: organizationId,
  observed_at: '2026-12-27T00:00:00Z',
  members: { active: 2, total: 4, activation_rate: 0.5 },
  notification_reach: 'unavailable',
  webhook_delivery: 'unavailable',
})

const platformHealth = platformDashboardHealthSchema.parse({
  scope: 'platform',
  observed_at: '2026-12-27T00:00:00Z',
  database: 'ready',
  cache: 'disabled',
  notification_reach: 'unavailable',
  webhook_delivery: 'unavailable',
})

function initialize() {
  const original = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['resources', 'organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test-csrf',
    },
    session,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(original, true)
    vi.restoreAllMocks()
  })
  return {
    renderDashboard: () =>
      root.render(
        <QueryClientProvider client={keyloQueries}>
          <AuditDashboard />
        </QueryClientProvider>,
      ),
    renderPlatform: () =>
      root.render(
        <QueryClientProvider client={keyloQueries}>
          <DashboardHealthPanel scope={{ type: 'platform' }} version={1} />
        </QueryClientProvider>,
      ),
  }
}

test('仅成员读取权限可展开即时诊断，折叠后重新读取', async () => {
  const { renderDashboard } = initialize()
  const read = vi
    .spyOn(keyloClient, 'getOrganizationDashboardHealth')
    .mockResolvedValueOnce(health)
    .mockResolvedValue({ ...health, members: { active: 3, total: 4, activation_rate: 0.75 } })
  const platform = vi.spyOn(keyloClient, 'getPlatformDashboardHealth')
  renderDashboard()
  const title = page.getByText(m.keylo_health_title(), { exact: true })
  await expect.element(title).toBeVisible()
  expect(read).not.toHaveBeenCalled()
  expect(page.getByRole('button', { name: m.keylo_dashboard_7d() }).query()).toBeNull()
  const summary = document.querySelector('summary')!
  summary.focus()
  await userEvent.keyboard('{Enter}')
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible()
  await expect
    .element(page.getByText(m.keylo_health_member_counts({ active: '2', total: '4' })))
    .toBeVisible()
  expect(read).toHaveBeenCalledWith(organizationId, expect.any(AbortSignal))
  expect(platform).not.toHaveBeenCalled()
  await title.click()
  await title.click()
  await expect.element(page.getByText('75%', { exact: true })).toBeVisible()
  expect(read).toHaveBeenCalledTimes(2)
  await page.getByRole('button', { name: m.keylo_health_refresh() }).click()
  await expect.poll(() => read.mock.calls.length).toBe(3)
})

test('平台诊断区分缓存未启用和不可用，并支持失败重试', async () => {
  const { renderPlatform } = initialize()
  const read = vi
    .spyOn(keyloClient, 'getPlatformDashboardHealth')
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: '' }),
    )
    .mockResolvedValueOnce(platformHealth)
    .mockResolvedValue({ ...platformHealth, cache: 'not_ready' })
  renderPlatform()
  await page.getByText(m.keylo_health_title(), { exact: true }).click()
  await expect.poll(() => read.mock.calls.length).toBe(1)
  await expect.element(page.getByRole('button', { name: m.keylo_retry() })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_retry() }).click()
  await expect.element(page.getByText(m.keylo_health_disabled(), { exact: true })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_health_refresh() }).click()
  await expect
    .poll(
      () =>
        Array.from(document.querySelectorAll('dt')).find(
          (term) => term.textContent === m.keylo_health_cache(),
        )?.nextElementSibling?.textContent,
    )
    .toBe(m.keylo_health_not_ready())
  await expect.element(page.getByText(/2026-12-27 00:00:00 UTC/)).toBeVisible()
})

test('诊断撤权时清除旧数据，刷新会话后恢复', async () => {
  const { renderDashboard } = initialize()
  vi.spyOn(keyloClient, 'getOrganizationDashboardHealth')
    .mockResolvedValueOnce(health)
    .mockRejectedValueOnce(new KeyloError(403, { code: 'forbidden', message: '', request_id: '' }))
    .mockResolvedValue(health)
  vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  renderDashboard()
  await page.getByText(m.keylo_health_title(), { exact: true }).click()
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_health_refresh() }).click()
  await expect.element(page.getByText(m.keylo_health_denied())).toBeVisible()
  await expect.element(page.getByText('50%', { exact: true })).not.toBeInTheDocument()
  await page.getByRole('button', { name: m.keylo_refresh() }).click()
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible()
})

test('组织切换后不显示原组织诊断，移除权限后隐藏入口', async () => {
  const { renderDashboard } = initialize()
  const read = vi
    .spyOn(keyloClient, 'getOrganizationDashboardHealth')
    .mockImplementation(async (org) => ({
      ...health,
      organization_id: org,
      members:
        org === organizationId ? health.members : { active: 0, total: 0, activation_rate: null },
    }))
  renderDashboard()
  await page.getByText(m.keylo_health_title(), { exact: true }).click()
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible()
  useKeylo.getState().setSession({
    ...session,
    organizations: [...session.organizations, { id: 'other', name: '另一组织' }],
    active_organization_id: 'other',
  })
  await expect.element(page.getByText('50%', { exact: true })).not.toBeInTheDocument()
  await page.getByText(m.keylo_health_title(), { exact: true }).click()
  await expect.element(page.getByText(m.keylo_health_no_members())).toBeVisible()
  expect(read).toHaveBeenCalledWith('other', expect.any(AbortSignal))
  useKeylo.getState().setSession({ ...session, permissions: [] })
  await expect
    .element(page.getByText(m.keylo_health_title(), { exact: true }))
    .not.toBeInTheDocument()
})

test('切换统计周期不会重复读取即时诊断', async () => {
  const { renderDashboard } = initialize()
  useKeylo.getState().setSession({
    ...session,
    permissions: ['organization.members.read', 'organization.audit.read'],
  })
  const read = vi.spyOn(keyloClient, 'getOrganizationDashboardHealth').mockResolvedValue(health)
  const unavailable = new KeyloError(503, { code: 'unavailable', message: '', request_id: '' })
  vi.spyOn(keyloClient, 'getOrganizationDashboardMetrics').mockRejectedValue(unavailable)
  vi.spyOn(keyloClient, 'getOrganizationDashboardInsights').mockRejectedValue(unavailable)
  renderDashboard()
  await page.getByText(m.keylo_health_title(), { exact: true }).click()
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_dashboard_7d() }).click()
  await page.getByRole('button', { name: m.keylo_dashboard_13w() }).click()
  await expect
    .element(page.getByRole('button', { name: m.keylo_dashboard_13w() }))
    .toHaveAttribute('aria-pressed', 'true')
  expect(read).toHaveBeenCalledTimes(1)
})
