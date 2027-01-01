import { m } from '@/paraglide/messages.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { dashboardDictionaryJobHealthSchema } from './dashboard-dictionary-health-contracts'
import { DashboardDictionaryJobHealth } from './dashboard-dictionary-job-health'
import { AuditDashboard } from './organization-dashboard'
import { keyloQueries, useKeylo } from './store'

const organizationId = 'test-organization'
const session: Session = {
  user: { id: 'test-user', name: 'Test user' },
  organizations: [{ id: organizationId, name: '测试组织' }],
  active_organization_id: organizationId,
  permissions: ['organization.dictionary_job_statistics.read'],
  platform_permissions: [],
  csrf_token: 'test-csrf',
}

const health = dashboardDictionaryJobHealthSchema.parse({
  scope: 'organization',
  organization_id: organizationId,
  range: '7d',
  basis: 'recorded_dictionary_jobs',
  coverage: 'unknown',
  observed_at: '2026-12-27T00:00:00Z',
  window_start: '2026-12-20T00:00:00Z',
  previous_start: '2026-12-13T00:00:00Z',
  current: {
    import: {
      total: 2,
      queued: 0,
      running: 0,
      succeeded: 1,
      failed: 1,
      cancelled: 0,
      success_rate: 0.5,
      failure_reasons: {
        source_changed: 1,
        permission_denied: 0,
        attempts_exhausted: 0,
        invalid_import_file: 0,
      },
    },
    export: {
      total: 1,
      queued: 1,
      running: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
      success_rate: null,
      failure_reasons: {
        source_changed: 0,
        permission_denied: 0,
        attempts_exhausted: 0,
        invalid_import_file: 0,
      },
    },
  },
  previous: null,
})

function DashboardHarness() {
  return (
    <QueryClientProvider client={keyloQueries}>
      <AuditDashboard />
    </QueryClientProvider>
  )
}

function HealthHarness() {
  const version = useKeylo((state) => state.scopeVersion)
  return (
    <QueryClientProvider client={keyloQueries}>
      <DashboardDictionaryJobHealth organizationId={organizationId} range="7d" version={version} />
    </QueryClientProvider>
  )
}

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
  return { host, root }
}

test('仅有字典任务权限时显示汇总、区分无终态，并可按键切换周期', async () => {
  const { host, root } = initialize()
  const read = vi
    .spyOn(keyloClient, 'getOrganizationDashboardDictionaryJobHealth')
    .mockImplementation(async (_org, range) =>
      range === '7d'
        ? health
        : dashboardDictionaryJobHealthSchema.parse({
            ...health,
            range,
            window_start: '2026-11-27T00:00:00Z',
            previous_start: '2026-10-28T00:00:00Z',
          }),
    )
  const audit = vi.spyOn(keyloClient, 'getOrganizationDashboardMetrics')
  const insights = vi.spyOn(keyloClient, 'getOrganizationDashboardInsights')
  const login = vi.spyOn(keyloClient, 'getOrganizationDashboardLoginStatistics')
  root.render(<DashboardHarness />)

  await expect
    .element(
      page.getByRole('heading', {
        name: m.keylo_dashboard_dictionary_job_health_title(),
        level: 3,
      }),
    )
    .toBeVisible()
  const importTable = page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_import() })
  const exportTable = page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_export() })
  await expect.element(importTable).toBeVisible()
  await expect.element(exportTable).toBeVisible()
  expect(host.textContent).toContain('50%')
  expect(host.textContent).toContain(m.keylo_dashboard_dictionary_job_no_rate_data())
  expect(host.textContent).toContain(m.keylo_dashboard_dictionary_job_source_changed())
  const tables = host.querySelectorAll('table')
  const cells = (table: HTMLTableElement, label: string) => {
    const row = Array.from(table.querySelectorAll('tr')).find(
      (item) => item.querySelector('th[scope="row"]')?.textContent === label,
    )
    return Array.from(row?.querySelectorAll('td') ?? [], (cell) => cell.textContent)
  }
  expect(cells(tables[0]!, m.keylo_dashboard_dictionary_job_rate_count())).toEqual([
    '2',
    m.keylo_dashboard_dictionary_job_empty(),
  ])
  expect(cells(tables[1]!, m.keylo_dashboard_dictionary_job_rate_count())).toEqual([
    '0',
    m.keylo_dashboard_dictionary_job_empty(),
  ])

  const week = page.getByRole('button', { name: m.keylo_dashboard_7d() })
  await userEvent.tab()
  await expect.element(week).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  expect(read).toHaveBeenCalledWith(organizationId, '7d', expect.any(AbortSignal))
  expect(audit).not.toHaveBeenCalled()
  expect(insights).not.toHaveBeenCalled()
  expect(login).not.toHaveBeenCalled()
})

test('撤销字典任务统计权限后清屏，刷新会话后恢复可访问表格', async () => {
  const { root } = initialize()
  const read = vi
    .spyOn(keyloClient, 'getOrganizationDashboardDictionaryJobHealth')
    .mockResolvedValueOnce(health)
    .mockRejectedValueOnce(new KeyloError(403, { code: 'forbidden', message: '', request_id: '' }))
    .mockResolvedValue(health)
  vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  root.render(<HealthHarness />)
  const table = page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_import() })
  await expect.element(table).toBeVisible()
  void keyloQueries.refetchQueries({ queryKey: ['keylo', 'workbench', 'organization'] })
  await expect.element(page.getByText(m.keylo_dashboard_dictionary_job_denied())).toBeVisible()
  await expect.element(table).not.toBeInTheDocument()
  await page.getByRole('button', { name: m.keylo_refresh() }).click()
  await expect.element(table).toBeVisible()
  expect(read).toHaveBeenCalledTimes(3)
})

test('失败任务产生真实零成功率，空周期和无计入任务分别显示', async () => {
  const { host, root } = initialize()
  const data = dashboardDictionaryJobHealthSchema.parse({
    ...health,
    current: {
      import: {
        total: 1,
        queued: 0,
        running: 0,
        succeeded: 0,
        failed: 1,
        cancelled: 0,
        success_rate: 0,
        failure_reasons: {
          source_changed: 1,
          permission_denied: 0,
          attempts_exhausted: 0,
          invalid_import_file: 0,
        },
      },
      export: health.current?.export,
    },
  })
  vi.spyOn(keyloClient, 'getOrganizationDashboardDictionaryJobHealth').mockResolvedValue(data)
  root.render(<HealthHarness />)
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_import() }))
    .toBeVisible()
  expect(host.textContent).toContain('0%')
  expect(host.textContent).toContain(m.keylo_dashboard_dictionary_job_no_rate_data())
  expect(host.textContent).toContain(m.keylo_dashboard_dictionary_job_empty())
})

test('无任务周期折叠明细，展开后仍可核对两个数据表', async () => {
  const { host, root } = initialize()
  vi.spyOn(keyloClient, 'getOrganizationDashboardDictionaryJobHealth').mockResolvedValue({
    ...health,
    current: null,
    previous: null,
  })
  root.render(<HealthHarness />)
  await expect.poll(() => host.querySelectorAll('details > summary').length).toBe(2)
  const summaries = host.querySelectorAll('details > summary')
  const tables = host.querySelectorAll('table')
  expect(tables).toHaveLength(2)
  expect((summaries[0]?.parentElement as HTMLDetailsElement | undefined)?.open).toBe(false)
  await page.getByText(m.keylo_dashboard_dictionary_job_import()).first().click()
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_import() }))
    .toBeVisible()
  expect(tables[0]?.textContent).toContain(m.keylo_dashboard_dictionary_job_empty())
  await page.getByText(m.keylo_dashboard_dictionary_job_export()).first().click()
  await expect
    .element(page.getByRole('table', { name: m.keylo_dashboard_dictionary_job_export() }))
    .toBeVisible()
})
