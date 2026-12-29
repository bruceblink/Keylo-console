import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { dashboardHealthSchema, platformDashboardHealthSchema } from './dashboard-health-contracts'
import { located, scenario, specification } from './openapi-pairing'

const inboxDelivery = {
  basis: 'inbox_recipient_records',
  window_start: '2026-12-20T12:00:00Z',
  recorded_publications: 2,
  recipient_records: 7,
}

function organizationHealth() {
  return {
    scope: 'organization',
    organization_id: 'org-first',
    observed_at: '2026-12-27T12:00:00.123456Z',
    members: { active: 3, total: 4, activation_rate: 0.75 },
    notification_reach: 'unavailable',
    webhook_delivery: 'unavailable',
  }
}

function platformHealth() {
  return {
    scope: 'platform',
    observed_at: '2026-12-27T12:00:00+00:00',
    database: 'ready',
    cache: 'disabled',
    notification_reach: 'unavailable',
    webhook_delivery: 'unavailable',
  }
}

describe('健康诊断数据约定', () => {
  it('区分不可用、没有发布和有收件记录，并拒绝个人信息', () => {
    const data = organizationHealth()
    expect(
      dashboardHealthSchema.safeParse({ ...data, notification_reach: inboxDelivery }).success,
    ).toBe(true)
    expect(
      platformDashboardHealthSchema.safeParse({
        ...platformHealth(),
        notification_reach: { ...inboxDelivery, recorded_publications: 0, recipient_records: 0 },
      }).success,
    ).toBe(true)
    expect(
      dashboardHealthSchema.safeParse({
        ...data,
        notification_reach: { ...inboxDelivery, recipient_ids: ['private'] },
      }).success,
    ).toBe(false)
  })

  it('区分无成员、全部停用和全部启用，并接受各缓存状态', () => {
    const data = organizationHealth()
    for (const members of [
      data.members,
      { active: 0, total: 0, activation_rate: null },
      { active: 0, total: 2, activation_rate: 0 },
      { active: 2, total: 2, activation_rate: 1 },
    ]) {
      expect(dashboardHealthSchema.safeParse({ ...data, members }).success).toBe(true)
    }
    for (const cache of ['ready', 'not_ready', 'disabled']) {
      expect(platformDashboardHealthSchema.safeParse({ ...platformHealth(), cache }).success).toBe(
        true,
      )
    }
  })

  it('拒绝不一致的比例、越界计数、非 UTC 时间和额外字段', () => {
    const data = organizationHealth()
    for (const invalid of [
      { ...data, scope: 'platform' },
      { ...data, organization_id: '' },
      { ...data, members: { active: 5, total: 4, activation_rate: 1 } },
      { ...data, members: { active: -1, total: 4, activation_rate: 0 } },
      { ...data, members: { active: 1.5, total: 4, activation_rate: 0.375 } },
      { ...data, members: { active: 0, total: 0, activation_rate: 0 } },
      { ...data, members: { active: 0, total: 2, activation_rate: null } },
      { ...data, members: { active: 3, total: 4, activation_rate: 0.5 } },
      { ...data, members: { active: 4, total: 4, activation_rate: 1.01 } },
      { ...data, members: { ...data.members, hidden: 1 } },
      { ...data, observed_at: '2026-12-27T12:00:00+01:00' },
      { ...data, observed_at: '2026-02-30T12:00:00Z' },
      { ...data, observed_at: '2026-12-27T12:00:00.1234567Z' },
      { ...data, notification_reach: 0 },
      { ...data, extra: true },
    ]) {
      expect(dashboardHealthSchema.safeParse(invalid).success).toBe(false)
    }
    for (const invalid of [
      { ...platformHealth(), database: 'not_ready' },
      { ...platformHealth(), cache: 'configured' },
      { ...platformHealth(), organization_id: 'org-first' },
      { ...platformHealth(), webhook_delivery: null },
    ]) {
      expect(platformDashboardHealthSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('客户端核对组织，拒绝错误响应和无效路径，并传递取消信号', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    const controller = new AbortController()
    fetcher.mockImplementationOnce(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
        }),
    )
    const pending = client.getOrganizationDashboardHealth('org-first', controller.signal)
    const requestSignal = fetcher.mock.calls[0]?.[1]?.signal
    controller.abort('scope changed')
    await expect(pending).rejects.toBe('scope changed')
    expect(requestSignal?.aborted).toBe(true)
    fetcher.mockResolvedValueOnce(Response.json(organizationHealth()))
    await expect(client.getOrganizationDashboardHealth('org-first')).resolves.toEqual(
      organizationHealth(),
    )
    fetcher.mockResolvedValueOnce(Response.json(organizationHealth()))
    await expect(client.getOrganizationDashboardHealth('org-second')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    fetcher.mockResolvedValueOnce(Response.json({ ...platformHealth(), cache: 'unknown' }))
    await expect(client.getPlatformDashboardHealth()).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getOrganizationDashboardHealth('../other')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
})

describe.skipIf(!specification)('健康诊断配对规格', () => {
  it('按规格读取组织与平台诊断，保留权限错误和依赖错误', async () => {
    for (const [id, scope, permission] of [
      ['getOrganizationDashboardHealth', 'organization', 'organization.members.read'],
      ['getPlatformDashboardHealth', 'platform', 'platform.audit.read'],
    ]) {
      const { method, operation } = located(id)
      expect(method).toBe('get')
      expect(operation['x-access-scope']).toBe(scope)
      expect(operation['x-required-permission']).toBe(permission)
      expect(operation.security?.some((entry) => 'sessionCookie' in entry)).toBe(true)
    }
    const recorded = { ...organizationHealth(), notification_reach: inboxDelivery }
    const { client, verifyCalls } = scenario([
      {
        id: 'getOrganizationDashboardHealth',
        status: 200,
        pathParams: { organization_id: 'org-first' },
        json: recorded,
      },
      { id: 'getPlatformDashboardHealth', status: 200, json: platformHealth() },
      {
        id: 'getOrganizationDashboardHealth',
        status: 403,
        pathParams: { organization_id: 'org-first' },
      },
      {
        id: 'getPlatformDashboardHealth',
        status: 503,
        json: { code: 'unavailable', message: '服务暂不可用。', request_id: 'req-1' },
      },
    ])
    await expect(client.getOrganizationDashboardHealth('org-first')).resolves.toEqual(recorded)
    await expect(client.getPlatformDashboardHealth()).resolves.toEqual(platformHealth())
    await expect(client.getOrganizationDashboardHealth('org-first')).rejects.toMatchObject({
      status: 403,
    })
    await expect(client.getPlatformDashboardHealth()).rejects.toMatchObject({ status: 503 })
    verifyCalls()
  })
})
