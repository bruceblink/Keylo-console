import { m } from '@/paraglide/messages.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { platformDashboardLoginStatisticsSchema } from './dashboard-login-contracts'
import { DashboardDeviceChart, DashboardLoginStatistics } from './dashboard-login-statistics'
import { AuditDashboard } from './organization-dashboard'
import { keyloQueries, useKeylo } from './store'

const session: Session = {
  user: { id: 'test-user', name: 'Test user' },
  organizations: [],
  permissions: [],
  platform_permissions: ['platform.login_statistics.read'],
  csrf_token: 'test-csrf',
}

const statistics = platformDashboardLoginStatisticsSchema.parse({
  scope: 'platform',
  range: '7d',
  basis: 'recorded_console_login_attempts',
  coverage: 'unknown',
  observed_at: '2026-12-27T00:00:00Z',
  window_start: '2026-12-20T00:00:00Z',
  previous_start: '2026-12-13T00:00:00Z',
  current: {
    attempts: 1,
    successful: 0,
    failed: 1,
    locked: 0,
    unavailable: 0,
    success_rate: 0,
    distinct_users: 0,
    devices: { desktop: 0, mobile: 0, tablet: 0, unknown: 0 },
  },
  previous: null,
})

test('无登录样本时展开数据表仍可查看周期和样本说明', async () => {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({ session, scopeVersion: 1, deniedPaths: [], transitioning: false })
  vi.spyOn(keyloClient, 'getPlatformDashboardLoginStatistics').mockResolvedValue({
    ...statistics,
    current: null,
    previous: null,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <DashboardLoginStatistics scope={{ type: 'platform' }} range="7d" version={1} />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  const summary = `${m.keylo_dashboard_login_title()} · ${m.keylo_dashboard_table()}`
  await expect.element(page.getByText(summary)).toBeVisible()
  expect(host.querySelector('details')?.open).toBe(false)
  await page.getByText(summary).click()
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_login_title() }))
    .toBeVisible()
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_login_devices() }))
    .toBeVisible()
  expect(host.textContent).toContain(m.keylo_dashboard_login_empty())
})

test('设备环图使用成功登录分布并复用统计查询', async () => {
  const data = platformDashboardLoginStatisticsSchema.parse({
    ...statistics,
    current: {
      ...statistics.current,
      attempts: 5,
      successful: 4,
      failed: 1,
      success_rate: 0.8,
      distinct_users: 3,
      devices: { desktop: 3, mobile: 1, tablet: 0, unknown: 0 },
    },
  })
  const original = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({ session, scopeVersion: 1, deniedPaths: [], transitioning: false })
  const read = vi.spyOn(keyloClient, 'getPlatformDashboardLoginStatistics').mockResolvedValue(data)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <DashboardLoginStatistics scope={{ type: 'platform' }} range="7d" version={1} />
      <DashboardDeviceChart scope={{ type: 'platform' }} range="7d" version={1} />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(original, true)
    vi.restoreAllMocks()
  })
  await expect.element(page.getByText(/75%/)).toBeVisible()
  await expect.element(page.getByText(/25%/)).toBeVisible()
  expect(read).toHaveBeenCalledTimes(1)
})

function StatisticsHarness() {
  const version = useKeylo((state) => state.scopeVersion)
  return (
    <QueryClientProvider client={keyloQueries}>
      <DashboardLoginStatistics scope={{ type: 'platform' }} range="7d" version={version} />
    </QueryClientProvider>
  )
}

test('登录统计撤权时清除数据，刷新会话后恢复数据表', async () => {
  const original = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({ session, scopeVersion: 1, deniedPaths: [], transitioning: false })
  const read = vi
    .spyOn(keyloClient, 'getPlatformDashboardLoginStatistics')
    .mockResolvedValueOnce(statistics)
    .mockRejectedValueOnce(new KeyloError(403, { code: 'forbidden', message: '', request_id: '' }))
    .mockResolvedValue(statistics)
  vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(<StatisticsHarness />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(original, true)
    vi.restoreAllMocks()
  })

  const table = page.getByRole('table', { name: m.keylo_dashboard_login_title() })
  await expect.element(table).toBeVisible()
  expect(host.textContent).toContain('0%')
  expect(host.textContent).toContain(m.keylo_dashboard_login_empty())
  await userEvent.tab()
  await expect
    .element(page.getByRole('region', { name: m.keylo_dashboard_login_title() }))
    .toHaveFocus()
  expect(read).toHaveBeenCalledTimes(1)
  void keyloQueries.refetchQueries({ queryKey: ['keylo', 'workbench', 'platform'] })
  await expect.element(page.getByText(m.keylo_dashboard_login_denied())).toBeVisible()
  await expect.element(table).not.toBeInTheDocument()
  await page.getByRole('button', { name: m.keylo_refresh() }).click()
  await expect.element(table).toBeVisible()
  expect(read).toHaveBeenCalledTimes(3)
})

test('仅有登录统计权限时可以查看统计并切换周期，不读取审计', async () => {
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
  const read = vi
    .spyOn(keyloClient, 'getPlatformDashboardLoginStatistics')
    .mockImplementation(async (range) =>
      range === '7d'
        ? statistics
        : {
            ...statistics,
            range,
            window_start: '2026-11-27T00:00:00Z',
            previous_start: '2026-10-28T00:00:00Z',
          },
    )
  const audit = vi.spyOn(keyloClient, 'getPlatformDashboardMetrics')
  const insights = vi.spyOn(keyloClient, 'getPlatformDashboardInsights')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <AuditDashboard />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(original, true)
    vi.restoreAllMocks()
  })
  await expect
    .element(page.getByRole('heading', { name: m.keylo_dashboard_login_platform_title() }))
    .toBeVisible()
  await page.getByRole('button', { name: m.keylo_dashboard_7d() }).click()
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_login_title() }))
    .toBeVisible()
  expect(read).toHaveBeenCalledWith('7d', expect.any(AbortSignal))
  expect(audit).not.toHaveBeenCalled()
  expect(insights).not.toHaveBeenCalled()
})
