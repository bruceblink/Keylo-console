import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { type DashboardRange } from './dashboard-contracts'
import {
  dashboardLoginStatisticsSchema,
  platformDashboardLoginStatisticsSchema,
} from './dashboard-login-contracts'
import { located, scenario, specification } from './openapi-pairing'

const day = 86_400_000
const end = Date.parse('2026-12-27T12:00:00.123Z')
const iso = (time: number) => new Date(time).toISOString()
const devices = { desktop: 1, mobile: 0, tablet: 0, unknown: 0 }

function platform(range: DashboardRange = '7d') {
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 91
  return {
    scope: 'platform',
    range,
    basis: 'recorded_console_login_attempts',
    coverage: 'unknown',
    observed_at: iso(end),
    window_start: iso(end - days * day),
    previous_start: iso(end - 2 * days * day),
    current: {
      attempts: 3,
      successful: 1,
      failed: 1,
      locked: 1,
      unavailable: 0,
      success_rate: 1 / 3,
      distinct_users: 1,
      devices,
    },
    previous: null,
  }
}

function organization(range: DashboardRange = '7d') {
  const { current: _current, ...base } = platform(range)
  return {
    ...base,
    scope: 'organization',
    organization_id: 'org-first',
    current: { successful: 1, distinct_users: 1, devices },
  }
}

describe('登录统计数据约定', () => {
  it('接受三个周期、无样本以及有失败记录的真实零成功率', () => {
    for (const range of ['7d', '30d', '13w'] as const) {
      expect(platformDashboardLoginStatisticsSchema.safeParse(platform(range)).success).toBe(true)
      expect(dashboardLoginStatisticsSchema.safeParse(organization(range)).success).toBe(true)
    }
    const data = platform()
    expect(
      platformDashboardLoginStatisticsSchema.safeParse({
        ...data,
        current: null,
        previous: null,
      }).success,
    ).toBe(true)
    expect(
      platformDashboardLoginStatisticsSchema.safeParse({
        ...data,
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
      }).success,
    ).toBe(true)
  })

  it('拒绝错误范围、时间、终态合计、成功率和终端分布', () => {
    const data = platform()
    for (const invalid of [
      { ...data, organization_id: 'org-first' },
      { ...data, previous_start: iso(end - 13 * day) },
      { ...data, current: { ...data.current, attempts: 4 } },
      { ...data, current: { ...data.current, success_rate: 0.5 } },
      { ...data, current: { ...data.current, distinct_users: 2 } },
      { ...data, current: { ...data.current, devices: { ...devices, mobile: 1 } } },
      { ...data, current: { ...data.current, attempts: 0, successful: 0, failed: 0, locked: 0 } },
      organization(),
    ]) {
      expect(platformDashboardLoginStatisticsSchema.safeParse(invalid).success).toBe(false)
    }
    const org = organization()
    for (const invalid of [
      platform(),
      { ...org, current: { ...org.current, successful: 0 } },
      { ...org, current: { ...org.current, success_rate: 1 } },
      { ...org, current: { ...org.current, distinct_users: 2 } },
      { ...org, extra: true },
    ]) {
      expect(dashboardLoginStatisticsSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('客户端核验组织与周期并在请求前拒绝非法输入', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    fetcher.mockResolvedValueOnce(Response.json(organization()))
    await expect(
      client.getOrganizationDashboardLoginStatistics('org-first', '7d'),
    ).resolves.toEqual(organization())
    fetcher.mockResolvedValueOnce(Response.json(organization()))
    await expect(
      client.getOrganizationDashboardLoginStatistics('org-second', '7d'),
    ).rejects.toMatchObject({
      code: 'invalid_response',
    })
    fetcher.mockResolvedValueOnce(Response.json(platform('30d')))
    await expect(client.getPlatformDashboardLoginStatistics('7d')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(
      client.getPlatformDashboardLoginStatistics('90d' as DashboardRange),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})

describe.skipIf(!specification)('登录统计配对规格', () => {
  it('核对两个读取权限、路径、周期和响应', async () => {
    const org = located('getOrganizationDashboardLoginStatistics').operation
    const global = located('getPlatformDashboardLoginStatistics').operation
    expect(org['x-required-permission']).toBe('organization.login_statistics.read')
    expect(org['x-access-scope']).toBe('organization')
    expect(global['x-required-permission']).toBe('platform.login_statistics.read')
    expect(global['x-access-scope']).toBe('platform')
    const { client, verifyCalls } = scenario([
      {
        id: 'getOrganizationDashboardLoginStatistics',
        status: 200,
        pathParams: { organization_id: 'org-first' },
        query: { range: '7d' },
        json: organization(),
      },
      {
        id: 'getPlatformDashboardLoginStatistics',
        status: 200,
        query: { range: '7d' },
        json: platform(),
      },
    ])
    await expect(
      client.getOrganizationDashboardLoginStatistics('org-first', '7d'),
    ).resolves.toEqual(organization())
    await expect(client.getPlatformDashboardLoginStatistics('7d')).resolves.toEqual(platform())
    verifyCalls()
  })
})
