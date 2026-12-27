import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import {
  dashboardMetricsSchema,
  platformDashboardMetricsSchema,
  type DashboardRange,
} from './dashboard-contracts'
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

function platformMetrics(range: DashboardRange = '7d') {
  const { organization_id: _org, ...data } = metrics(range)
  const current = { ...counts, system: 0 }
  return {
    ...data,
    scope: 'platform',
    current,
    buckets: data.buckets.map((bucket, index) => ({
      ...bucket,
      current: index === 0 ? current : empty,
    })),
  }
}

describe('平台看板统计', () => {
  it('接受三个周期，拒绝组织范围、组织标识和平台未记录的结果', () => {
    for (const range of ['7d', '30d', '13w'] as const) {
      expect(platformDashboardMetricsSchema.safeParse(platformMetrics(range)).success).toBe(true)
    }
    const data = platformMetrics()
    const denied = { total: 3, success: 1, failed: 1, denied: 1, system: 0 }
    const system = { ...data.current, system: 1 }
    for (const value of [
      metrics(),
      { ...data, organization_id: 'org-1' },
      {
        ...data,
        current: denied,
        buckets: data.buckets.map((bucket, i) => (i ? bucket : { ...bucket, current: denied })),
      },
      {
        ...data,
        current: system,
        buckets: data.buckets.map((bucket, i) => (i ? bucket : { ...bucket, current: system })),
      },
    ]) {
      expect(platformDashboardMetricsSchema.safeParse(value).success).toBe(false)
    }
    expect(dashboardMetricsSchema.safeParse(data).success).toBe(false)
  })

  it('客户端拒绝错误范围和周期，并在发送前校验输入', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    fetcher.mockResolvedValueOnce(Response.json(metrics()))
    await expect(client.getPlatformDashboardMetrics('7d')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    fetcher.mockResolvedValueOnce(Response.json(platformMetrics('30d')))
    await expect(client.getPlatformDashboardMetrics('7d')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getPlatformDashboardMetrics('90d' as DashboardRange)).rejects.toMatchObject(
      { code: 'invalid_input' },
    )
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})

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
    const wrongMicrosecond = metrics()
    wrongMicrosecond.buckets[0]!.start = wrongMicrosecond.buckets[0]!.start.replace(
      '.123Z',
      '.123001Z',
    )
    const invalidUtc = { ...metrics(), observed_at: '2026-12-27T12:00:00.123+01:00' }
    for (const value of [
      wrongWindow,
      wrongBucket,
      wrongTotal,
      wrongSystem,
      wrongMicrosecond,
      invalidUtc,
    ]) {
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
  it('核对平台权限、查询参数和响应结构', async () => {
    const { operation } = located('getPlatformDashboardMetrics')
    expect(operation['x-required-permission']).toBe('platform.audit.read')
    expect(operation['x-access-scope']).toBe('platform')
    const data = platformMetrics()
    const { client, verifyCalls } = scenario([
      {
        id: 'getPlatformDashboardMetrics',
        status: 200,
        query: { range: '7d' },
        json: data,
      },
    ])
    await expect(client.getPlatformDashboardMetrics('7d')).resolves.toEqual(data)
    verifyCalls()
  })
})
