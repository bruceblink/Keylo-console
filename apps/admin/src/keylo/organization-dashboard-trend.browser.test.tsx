import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'
import { page } from 'vitest/browser'

import { type DashboardMetrics } from './dashboard-contracts'
import { DashboardMetricCards } from './organization-dashboard'
import { OrganizationDashboardTrend } from './organization-dashboard-trend'

function metrics(total: number): DashboardMetrics {
  const empty = { total: 0, success: 0, failed: 0, denied: 0, system: 0 }
  const current = { ...empty, total, success: total }
  const start = Date.parse('2026-12-20T00:00:00Z')
  const date = (day: number) => new Date(start + day * 86_400_000).toISOString()
  return {
    scope: 'organization',
    organization_id: 'org-1',
    range: '7d',
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: date(7),
    window_start: date(0),
    previous_start: date(-7),
    current,
    previous: empty,
    buckets: Array.from({ length: 7 }, (_, index) => ({
      start: date(index),
      end: date(index + 1),
      current: index === 0 ? current : empty,
      previous: empty,
    })),
  }
}

test('零操作不绘制空趋势图，展开数据表可核对全部时间段', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(<OrganizationDashboardTrend data={metrics(0)} />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.element(page.getByText(m.keylo_dashboard_trend_empty())).toBeVisible()
  expect(host.querySelector('.recharts-wrapper')).toBeNull()
  await page.getByText(m.keylo_dashboard_table()).click()
  await expect
    .element(page.getByRole('columnheader', { name: m.keylo_dashboard_denied() }))
    .toBeVisible()
  expect(host.querySelectorAll('tbody tr')).toHaveLength(7)
})

test('有操作时加载趋势图并保留数据表', async () => {
  const host = document.createElement('div')
  host.style.width = '800px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<OrganizationDashboardTrend data={metrics(2)} />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect
    .poll(() => host.querySelector('.recharts-area-area')?.getAttribute('d')?.length ?? 0, {
      timeout: 5000,
    })
    .toBeGreaterThan(0)
  await page.getByText(m.keylo_dashboard_table()).click()
  await expect
    .element(page.getByRole('columnheader', { name: m.keylo_dashboard_success() }))
    .toBeVisible()
  expect(host.querySelector('tbody td')?.textContent).toBe('2')
})

test('窄卡片的指标名称、数值和上期说明不重叠', async () => {
  const host = document.createElement('div')
  host.style.cssText = 'width:320px;max-width:100%;container-type:inline-size;'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<DashboardMetricCards data={metrics(0)} />)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.poll(() => host.querySelectorAll('dt').length).toBe(4)
  for (const card of host.querySelectorAll('[data-slot="card"]')) {
    const label = card.querySelector('dt')!.getBoundingClientRect()
    const values = Array.from(card.querySelectorAll('dd'), (item) => item.getBoundingClientRect())
    expect(label.bottom).toBeLessThanOrEqual(values[0]!.top)
    expect(values[0]!.bottom).toBeLessThanOrEqual(values[1]!.top)
  }
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
})
