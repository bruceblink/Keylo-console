import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { dashboardMetricsSchema, type DashboardRange } from './dashboard-contracts'
import { located, scenario, specification } from './openapi-pairing'

const day = 86_400_000
const end = Date.parse('2026-12-27T12:00:00.123Z')
const date = (time: number) => new Date(time).toISOString()
const counts = { total: 3, success: 2, failed: 1, denied: 0, system: 1 }
const empty = { total: 0, success: 0, failed: 0, denied: 0, system: 0 }

function metrics(range: DashboardRange = '7d') {
  const size = range === '7d' ? 7 : range === '30d' ? 30 : 13
  const width = range === '13w' ? 7 * day : day
  return {
    scope: 'organization',
    organization_id: 'org-1',
    range,
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: date(end),
    window_start: date(end - size * width),
    previous_start: date(end - 2 * size * width),
    current: counts,
    previous: empty,
    buckets: Array.from({ length: size }, (_, index) => ({
      start: date(end - (size - index) * width),
      end: date(end - (size - index - 1) * width),
      current: index === 0 ? counts : empty,
      previous: empty,
    })),
  }
}

describe('组织看板统计', () => {
  it('接受完整时间窗和实际记录数', () => {
    for (const range of ['7d', '30d', '13w'] as const) {
      expect(dashboardMetricsSchema.safeParse(metrics(range)).success).toBe(true)
    }
  })

  it('拒绝错误时间窗、分桶和不一致计数', () => {
    const wrongWindow = { ...metrics(), previous_start: date(end - 13 * day) }
    const wrongBucket = metrics()
    wrongBucket.buckets[2]!.start = date(end - 4 * day)
    const wrongTotal = { ...metrics(), current: { ...counts, total: 4 } }
    const wrongSystem = { ...metrics(), current: { ...counts, system: 4 } }
    for (const value of [wrongWindow, wrongBucket, wrongTotal, wrongSystem]) {
      expect(dashboardMetricsSchema.safeParse(value).success).toBe(false)
    }
  })

  it('拒绝其他组织、其他周期及非法输入', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    fetcher.mockResolvedValueOnce(Response.json({ ...metrics(), organization_id: 'org-2' }))
    await expect(client.getOrganizationDashboardMetrics('org-1', '7d')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    fetcher.mockResolvedValueOnce(Response.json(metrics('30d')))
    await expect(client.getOrganizationDashboardMetrics('org-1', '7d')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.getOrganizationDashboardMetrics('org-1', '90d' as DashboardRange),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

describe.skipIf(!specification)('组织看板配对规格', () => {
  it('核对权限、查询参数和真实响应结构', async () => {
    const { operation } = located('getOrganizationDashboardMetrics')
    expect(operation['x-required-permission']).toBe('organization.audit.read')
    expect(operation['x-access-scope']).toBe('organization')
    const data = metrics()
    const { client, verifyCalls } = scenario([
      {
        id: 'getOrganizationDashboardMetrics',
        status: 200,
        pathParams: { organization_id: 'org-1' },
        query: { range: '7d' },
        json: data,
      },
    ])
    await expect(client.getOrganizationDashboardMetrics('org-1', '7d')).resolves.toEqual(data)
    verifyCalls()
  })
})
