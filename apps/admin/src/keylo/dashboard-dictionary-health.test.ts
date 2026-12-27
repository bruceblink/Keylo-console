import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { type DashboardRange } from './dashboard-contracts'
import { dashboardDictionaryJobHealthSchema } from './dashboard-dictionary-health-contracts'
import { located, scenario, specification } from './openapi-pairing'

const day = 86_400_000
const end = Date.parse('2026-12-27T12:00:00.123Z')
const iso = (time: number) => new Date(time).toISOString()
const reasons = {
  source_changed: 1,
  permission_denied: 0,
  attempts_exhausted: 0,
  invalid_import_file: 0,
}

function counts() {
  return {
    total: 4,
    queued: 1,
    running: 1,
    succeeded: 1,
    failed: 1,
    cancelled: 0,
    success_rate: 0.5,
    failure_reasons: reasons,
  }
}

function emptyCounts() {
  return {
    total: 0,
    queued: 0,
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
  }
}

function health(range: DashboardRange = '7d') {
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 91
  return {
    scope: 'organization',
    organization_id: 'org-first',
    range,
    basis: 'recorded_dictionary_jobs',
    coverage: 'unknown',
    observed_at: iso(end),
    window_start: iso(end - days * day),
    previous_start: iso(end - 2 * days * day),
    current: { import: counts(), export: emptyCounts() },
    previous: null,
  }
}

describe('字典任务健康数据约定', () => {
  it('接受三个周期、空周期及无终态和真实零成功率', () => {
    for (const range of ['7d', '30d', '13w'] as const) {
      const data = health(range)
      expect(dashboardDictionaryJobHealthSchema.safeParse(data).success).toBe(true)
      expect(dashboardDictionaryJobHealthSchema.safeParse({ ...data, current: null }).success).toBe(
        true,
      )
    }
    const data = health()
    const queued = { ...emptyCounts(), total: 1, queued: 1 }
    const failed = { ...counts(), total: 1, queued: 0, running: 0, succeeded: 0, success_rate: 0 }
    expect(
      dashboardDictionaryJobHealthSchema.safeParse({
        ...data,
        current: { import: queued, export: failed },
      }).success,
    ).toBe(true)
  })

  it('拒绝错误范围、时间、状态合计、成功率和失败分类', () => {
    const data = health()
    for (const invalid of [
      { ...data, scope: 'platform' },
      { ...data, previous_start: iso(end - 13 * day) },
      { ...data, current: { import: { ...counts(), total: 5 }, export: emptyCounts() } },
      { ...data, current: { import: emptyCounts(), export: emptyCounts() } },
      { ...data, previous: { import: emptyCounts(), export: emptyCounts() } },
      { ...data, current: { import: { ...counts(), success_rate: 1 }, export: emptyCounts() } },
      { ...data, current: { import: counts(), export: { ...emptyCounts(), success_rate: 0 } } },
      {
        ...data,
        current: {
          import: { ...counts(), failure_reasons: { ...reasons, source_changed: 0 } },
          export: emptyCounts(),
        },
      },
      {
        ...data,
        current: {
          import: { ...counts(), failure_reasons: { ...reasons, other: 1 } },
          export: emptyCounts(),
        },
      },
    ]) {
      expect(dashboardDictionaryJobHealthSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('客户端核对组织和周期，非法输入不发请求', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    fetcher.mockResolvedValueOnce(Response.json(health()))
    await expect(
      client.getOrganizationDashboardDictionaryJobHealth('org-first', '7d'),
    ).resolves.toEqual(health())
    fetcher.mockResolvedValueOnce(Response.json(health()))
    await expect(
      client.getOrganizationDashboardDictionaryJobHealth('org-second', '7d'),
    ).rejects.toMatchObject({ code: 'invalid_response' })
    fetcher.mockResolvedValueOnce(Response.json(health('30d')))
    await expect(
      client.getOrganizationDashboardDictionaryJobHealth('org-first', '7d'),
    ).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(
      client.getOrganizationDashboardDictionaryJobHealth('org-first', '90d' as DashboardRange),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})

describe.skipIf(!specification)('字典任务健康配对规格', () => {
  it('核对操作权限、范围和响应', async () => {
    const operation = located('getOrganizationDashboardDictionaryJobHealth').operation
    expect(operation['x-required-permission']).toBe('organization.dictionary_job_statistics.read')
    expect(operation['x-access-scope']).toBe('organization')
    const { client, verifyCalls } = scenario([
      {
        id: 'getOrganizationDashboardDictionaryJobHealth',
        status: 200,
        pathParams: { organization_id: 'org-first' },
        query: { range: '7d' },
        json: health(),
      },
    ])
    await expect(
      client.getOrganizationDashboardDictionaryJobHealth('org-first', '7d'),
    ).resolves.toEqual(health())
    verifyCalls()
  })
})
