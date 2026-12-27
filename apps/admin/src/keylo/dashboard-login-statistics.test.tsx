import { m } from '@/paraglide/messages.js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { DashboardLoginStatistics } from './dashboard-login-statistics'
const platform = {
  scope: 'platform',
  range: '7d',
  basis: 'recorded_console_login_attempts',
  coverage: 'unknown',
  observed_at: '2026-12-27T00:00:00Z',
  window_start: '2026-12-20T00:00:00Z',
  previous_start: '2026-12-13T00:00:00Z',
  current: {
    attempts: 2,
    successful: 0,
    failed: 2,
    locked: 0,
    unavailable: 0,
    success_rate: 0,
    distinct_users: 0,
    devices: { desktop: 0, mobile: 0, tablet: 0, unknown: 0 },
  },
  previous: null,
}

function renderStatistics(data?: unknown) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (data !== undefined) {
    queries.setQueryData(
      ['keylo', 'workbench', 'platform', '', 1, 'dashboard', '7d', 'login-statistics'],
      data,
    )
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <DashboardLoginStatistics scope={{ type: 'platform' }} range="7d" version={1} />
    </QueryClientProvider>,
  )
}

it('以带表头的数据表区分真实零成功率和无历史样本', () => {
  const html = renderStatistics(platform)
  expect(html).toContain('<table')
  expect(html).toContain('scope="col"')
  expect(html).toContain('scope="row"')
  expect(html).toContain('0%')
  expect(html).toContain(m.keylo_dashboard_login_empty())
  expect(html).toContain(m.keylo_dashboard_login_devices())
})

it('加载时不显示统计表', () => {
  const html = renderStatistics()
  expect(html).toContain(m.keylo_loading())
  expect(html).not.toContain('<table')
})
