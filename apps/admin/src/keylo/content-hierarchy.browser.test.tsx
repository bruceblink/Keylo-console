import '@/styles/index.css'

import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test } from 'vitest'

import type { DashboardMetrics } from './dashboard-contracts'
import { PageHeader } from './org-ui'
import { OrganizationDashboardTrend } from './organization-dashboard-trend'

function metrics(): DashboardMetrics {
  const counts = { total: 2, success: 2, failed: 0, denied: 0, system: 0 }
  const empty = { total: 0, success: 0, failed: 0, denied: 0, system: 0 }
  return {
    scope: 'organization',
    organization_id: 'org-1',
    range: '7d',
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: '2026-12-27T00:00:00Z',
    window_start: '2026-12-20T00:00:00Z',
    previous_start: '2026-12-13T00:00:00Z',
    current: counts,
    previous: empty,
    buckets: [
      {
        start: '2026-12-20T00:00:00Z',
        end: '2026-12-21T00:00:00Z',
        current: counts,
        previous: empty,
      },
    ],
  }
}

for (const width of [320, 900]) {
  test(`标题与正文在 ${width}px 下保持清晰的层级和可用宽度`, async () => {
    const host = document.createElement('div')
    host.style.width = `${width}px`
    document.body.append(host)
    const root = createRoot(host)
    root.render(
      <>
        <PageHeader title="组织审计" description="查看组织操作记录" />
        <OrganizationDashboardTrend data={metrics()} />
      </>,
    )
    onTestFinished(() => {
      root.unmount()
      host.remove()
    })
    await expect.poll(() => host.querySelector('h3')?.textContent).toBeTruthy()
    const pageTitle = host.querySelector('h1')!.getBoundingClientRect()
    const heading = host.querySelector('h1')!
    heading.focus()
    expect(parseFloat(getComputedStyle(heading).outlineWidth)).toBeLessThanOrEqual(1)
    // 段落本身占满一行，测量文字范围才能包含内边距产生的缩进。
    const descriptionText = document.createRange()
    descriptionText.selectNodeContents(host.querySelector('header p')!)
    const pageDescription = descriptionText.getBoundingClientRect()
    const card = host.querySelector('[data-slot="card"]')!
    const title = card.querySelector('h3')!.getBoundingClientRect()
    const summary = card.querySelector('p')!.getBoundingClientRect()
    const legend = card
      .querySelector('[aria-hidden="true"]')!
      .parentElement!.getBoundingClientRect()
    expect(pageDescription.left - pageTitle.left).toBeGreaterThanOrEqual(8)
    expect(summary.left - title.left).toBeGreaterThanOrEqual(8)
    expect(legend.left - title.left).toBeGreaterThanOrEqual(8)
    expect(summary.left - title.left).toBeLessThanOrEqual(16)
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
  })
}
