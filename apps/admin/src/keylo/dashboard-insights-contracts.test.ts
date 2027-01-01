import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { type DashboardRange } from './dashboard-contracts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'
import { located, scenario, specification } from './openapi-pairing'

const end = Date.parse('2026-12-27T12:00:00Z')
const day = 86_400_000
const iso = (time: number) => new Date(time).toISOString()

function insights() {
  return {
    scope: 'organization',
    organization_id: 'org-first',
    range: '7d',
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: iso(end),
    window_start: iso(end - 7 * day),
    previous_start: iso(end - 14 * day),
    management_users: { current: 2, previous: 1 },
    modules: {
      total: 3,
      top: [
        { module: 'dictionaries', count: 2 },
        { module: 'approvals', count: 1 },
      ],
    },
    recent: [
      {
        id: 'event-b',
        action: 'dictionary.create',
        module: 'dictionaries',
        result: 'success',
        occurred_at: iso(end - day),
      },
      {
        id: 'event-a',
        action: 'approval.expire',
        module: 'approvals',
        result: 'success',
        occurred_at: iso(end - 2 * day),
      },
    ],
  }
}

describe('组织审计详情', () => {
  it('接受完整窗口与零记录', () => {
    expect(dashboardInsightsSchema.safeParse(insights()).success).toBe(true)
    expect(
      dashboardInsightsSchema.safeParse({
        ...insights(),
        management_users: { current: 0, previous: 0 },
        modules: { total: 0, top: [] },
        recent: [],
      }).success,
    ).toBe(true)
  })

  it('文件删除动作仅属于组织文件模块', () => {
    const data = insights()
    const recent = [{ ...data.recent[0], action: 'file.delete', module: 'files' }]
    const modules = { total: 1, top: [{ module: 'files', count: 1 }] }
    const management_users = { current: 1, previous: 0 }
    expect(
      dashboardInsightsSchema.safeParse({ ...data, recent, modules, management_users }).success,
    ).toBe(true)
    const { organization_id: _organization, ...shared } = data
    expect(
      platformDashboardInsightsSchema.safeParse({
        ...shared,
        scope: 'platform',
        recent,
        modules,
        management_users,
      }).success,
    ).toBe(false)
    expect(
      dashboardInsightsSchema.safeParse({
        ...data,
        recent: [{ ...recent[0], module: 'dictionaries' }],
        modules,
        management_users,
      }).success,
    ).toBe(false)
  })

  it('字典删除动作可出现在平台和组织的字典模块', () => {
    const data = insights()
    const recent = [{ ...data.recent[0], action: 'dictionary.delete' }]
    expect(dashboardInsightsSchema.safeParse({ ...data, recent }).success).toBe(true)
    const { organization_id: _organization, ...shared } = data
    expect(
      platformDashboardInsightsSchema.safeParse({
        ...shared,
        scope: 'platform',
        recent,
        modules: { total: 2, top: [{ module: 'dictionaries', count: 2 }] },
      }).success,
    ).toBe(true)
    expect(
      dashboardInsightsSchema.safeParse({
        ...data,
        recent: [{ ...recent[0], module: 'files' }],
      }).success,
    ).toBe(false)
  })
})

describe('看板详情范围与一致性', () => {
  it('拒绝范围、时间、分母、排名和事件不一致', () => {
    const data = insights()
    const invalid = [
      { ...data, previous_start: iso(end - 13 * day) },
      { ...data, management_users: { current: 4, previous: 0 } },
      { ...data, modules: { total: 3, top: [{ module: 'dictionaries', count: 2 }] } },
      { ...data, modules: { total: 3, top: [data.modules.top[1], data.modules.top[0]] } },
      { ...data, modules: { total: 4, top: [data.modules.top[0], data.modules.top[0]] } },
      { ...data, recent: [...data.recent].reverse() },
      { ...data, recent: [{ ...data.recent[0], module: 'files' }] },
      { ...data, recent: [{ ...data.recent[0], action: 'invitation.accept' }] },
      { ...data, recent: [{ ...data.recent[0], occurred_at: iso(end) }] },
      { ...data, recent: [data.recent[0], data.recent[0]] },
      { ...data, extra: true },
    ]
    for (const value of invalid) {
      expect(dashboardInsightsSchema.safeParse(value).success).toBe(false)
    }
  })

  it('平台拒绝组织标识、组织动作与组织模块', () => {
    const data = insights()
    const platform = {
      ...data,
      scope: 'platform',
      organization_id: undefined,
      management_users: { current: 1, previous: 0 },
      modules: { total: 2, top: [{ module: 'dictionaries', count: 2 }] },
      recent: [data.recent[0]],
    }
    const { organization_id: _organization, ...withoutOrganization } = platform
    expect(platformDashboardInsightsSchema.safeParse(withoutOrganization).success).toBe(true)
    expect(platformDashboardInsightsSchema.safeParse(platform).success).toBe(false)
    expect(
      platformDashboardInsightsSchema.safeParse({ ...withoutOrganization, recent: data.recent })
        .success,
    ).toBe(false)
    expect(
      platformDashboardInsightsSchema.safeParse({
        ...withoutOrganization,
        modules: { total: 2, top: [{ module: 'files', count: 2 }] },
      }).success,
    ).toBe(false)
  })

  it('账号动作只出现在平台账号模块', () => {
    const data = insights()
    const { organization_id: _organization, ...shared } = data
    for (const action of ['account.enable', 'account.disable']) {
      const recent = [{ ...data.recent[0], action, module: 'accounts' }]
      const modules = { total: 1, top: [{ module: 'accounts', count: 1 }] }
      const platform = {
        ...shared,
        scope: 'platform',
        management_users: { current: 1, previous: 0 },
        modules,
        recent,
      }
      expect(platformDashboardInsightsSchema.safeParse(platform).success).toBe(true)
      expect(dashboardInsightsSchema.safeParse({ ...data, modules, recent }).success).toBe(false)
      expect(
        platformDashboardInsightsSchema.safeParse({
          ...platform,
          recent: [{ ...recent[0], module: 'dictionaries' }],
        }).success,
      ).toBe(false)
    }
  })

  it('身份源模块和动作仅出现在平台看板', () => {
    const data = insights()
    const { organization_id: _organization, ...shared } = data
    for (const action of [
      'identity_source.enable',
      'identity_source.disable',
      'identity_source.create',
      'identity_source.replace',
    ]) {
      const recent = [{ ...data.recent[0], action, module: 'identity_sources' }]
      const modules = { total: 1, top: [{ module: 'identity_sources', count: 1 }] }
      expect(
        platformDashboardInsightsSchema.safeParse({
          ...shared,
          scope: 'platform',
          recent,
          modules,
          management_users: { current: 1, previous: 0 },
        }).success,
      ).toBe(true)
      expect(dashboardInsightsSchema.safeParse({ ...data, recent, modules }).success).toBe(false)
      expect(dashboardInsightsSchema.safeParse({ ...data, recent: [], modules }).success).toBe(
        false,
      )
      expect(
        platformDashboardInsightsSchema.safeParse({
          ...shared,
          scope: 'platform',
          modules,
          recent: [{ ...recent[0], module: 'accounts' }],
          management_users: { current: 1, previous: 0 },
        }).success,
      ).toBe(false)
    }
  })
})

describe('审计详情客户端', () => {
  it('客户端校验组织和周期并传递取消信号', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    const controller = new AbortController()
    const signal = controller.signal
    fetcher.mockImplementationOnce(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
        }),
    )
    const pending = client.getOrganizationDashboardInsights('org-first', '7d', signal)
    const requestSignal = fetcher.mock.calls[0][1]?.signal
    controller.abort('scope changed')
    await expect(pending).rejects.toBe('scope changed')
    expect(requestSignal?.aborted).toBe(true)
    fetcher.mockResolvedValueOnce(Response.json(insights()))
    await expect(client.getOrganizationDashboardInsights('org-first', '7d')).resolves.toEqual(
      insights(),
    )
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining('/organizations/org-first/dashboard/insights?range=7d'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    fetcher.mockResolvedValueOnce(Response.json(insights()))
    await expect(client.getOrganizationDashboardInsights('org-second', '7d')).rejects.toMatchObject(
      {
        code: 'invalid_response',
      },
    )
    fetcher.mockResolvedValueOnce(Response.json(insights()))
    await expect(client.getOrganizationDashboardInsights('org-first', '30d')).rejects.toMatchObject(
      {
        code: 'invalid_response',
      },
    )
    await expect(
      client.getPlatformDashboardInsights('90d' as DashboardRange),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
})

describe.skipIf(!specification)('审计详情配对规格', () => {
  it('核对组织和平台权限、路径、周期与响应', async () => {
    const organization = insights()
    const { organization_id: _organization, ...shared } = organization
    const platform = {
      ...shared,
      scope: 'platform',
      management_users: { current: 1, previous: 0 },
      modules: { total: 2, top: [{ module: 'dictionaries', count: 2 }] },
      recent: [organization.recent[0]],
    }
    const orgOperation = located('getOrganizationDashboardInsights').operation
    const platformOperation = located('getPlatformDashboardInsights').operation
    expect(orgOperation['x-required-permission']).toBe('organization.audit.read')
    expect(orgOperation['x-access-scope']).toBe('organization')
    expect(platformOperation['x-required-permission']).toBe('platform.audit.read')
    expect(platformOperation['x-access-scope']).toBe('platform')
    const { client, verifyCalls } = scenario([
      {
        id: 'getOrganizationDashboardInsights',
        status: 200,
        pathParams: { organization_id: 'org-first' },
        query: { range: '7d' },
        json: organization,
      },
      {
        id: 'getPlatformDashboardInsights',
        status: 200,
        query: { range: '7d' },
        json: platform,
      },
    ])
    await expect(client.getOrganizationDashboardInsights('org-first', '7d')).resolves.toEqual(
      organization,
    )
    await expect(client.getPlatformDashboardInsights('7d')).resolves.toEqual(platform)
    verifyCalls()
  })
})
