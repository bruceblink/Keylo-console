import { expect, test, type Page, type Request } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus, responseFor } from './real-org-browser'

type Scope = 'platform' | 'organization'
type Range = '7d' | '30d' | '13w'
type Period = {
  successful: number
  distinct_users: number
  devices: { desktop: number; mobile: number; tablet: number; unknown: number }
  attempts?: number
  failed?: number
  locked?: number
  unavailable?: number
  success_rate?: number
}
type Statistics = {
  scope: Scope
  organization_id?: string
  range: Range
  basis: string
  coverage: string
  current: Period | null
  previous: Period | null
}

function path(scope: Scope, org: string) {
  return scope === 'platform'
    ? '/api/v1/platform/dashboard/login-statistics'
    : `/api/v1/organizations/${org}/dashboard/login-statistics`
}

async function read(
  page: Page,
  scope: Scope,
  org: string,
  range: Range,
  action: () => Promise<unknown>,
) {
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const url = new URL(reply.url())
      return (
        reply.request().method() === 'GET' &&
        url.pathname === path(scope, org) &&
        url.searchParams.get('range') === range
      )
    }),
    action(),
  ])
  requireStatus(response, 200)
  const data = await readJson<Statistics>(response)
  expect(data.scope).toBe(scope)
  expect(data.organization_id).toBe(scope === 'organization' ? org : undefined)
  expect(data.range).toBe(range)
  expect(data.basis).toBe('recorded_console_login_attempts')
  expect(data.coverage).toBe('unknown')
  for (const period of [data.current, data.previous]) {
    if (!period) {
      continue
    }
    expect(Object.values(period.devices).reduce((sum, count) => sum + count, 0)).toBe(
      period.successful,
    )
    if (scope === 'platform') {
      expect(period.attempts).toBe(
        period.successful + (period.failed ?? 0) + (period.locked ?? 0) + (period.unavailable ?? 0),
      )
      expect(period.success_rate).toBe(period.successful / (period.attempts ?? 1))
    } else {
      expect(period).not.toHaveProperty('success_rate')
      expect(period).not.toHaveProperty('failed')
    }
  }
  await expect(page.getByRole('table', { name: '登录统计', exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: '成功登录终端分布', exact: true })).toBeVisible()
  return data
}

async function orgId(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function sessionId(page: Page) {
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  return (await readJson<{ user: { id: string } }>(response)).user.id
}

test('real login statistics ranges and scopes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const org = await orgId(page)
    let platformRequests = 0
    const watch = (request: Request) => {
      if (new URL(request.url()).pathname === path('platform', org)) {
        platformRequests++
      }
    }
    page.on('request', watch)
    try {
      const initial = await read(page, 'organization', org, '30d', () => page.goto('/setup/admin'))
      expect(platformRequests).toBe(0)
      expect(initial.current?.successful ?? 0).toBeGreaterThan(0)
      const week = page.getByRole('button', { name: '7 天', exact: true })
      await week.focus()
      await read(page, 'organization', org, '7d', () => week.press('Enter'))
      await read(page, 'platform', org, '7d', () =>
        page.getByRole('button', { name: '平台', exact: true }).click(),
      )
      await read(page, 'platform', org, '13w', () =>
        page.getByRole('button', { name: '13 周', exact: true }).click(),
      )
      const region = page.getByRole('region', { name: '登录统计', exact: true })
      await region.focus()
      await expect(region).toBeFocused()
      await read(page, 'organization', org, '13w', () =>
        page.getByRole('button', { name: '组织', exact: true }).click(),
      )
    } finally {
      page.off('request', watch)
    }
  })
})

test('real login statistics permission revocation and recovery', async ({ browser, baseURL }) => {
  test.skip(process.env.KEYLO_E2E_LOGIN_READER !== '1', '需要隔离库的登录统计只读成员')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await orgId(admin)
    const { path: bindingPath, binding } = await openBinding(
      admin,
      required('KEYLO_E2E_MEMBER_USERNAME'),
    )
    expect(binding.data.role_ids).toEqual(['keylo-console-org-member'])
    expect(binding.data.has_protected_roles).toBe(false)
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      const id = await sessionId(member)
      await read(member, 'organization', org, '30d', () => member.goto('/setup/admin'))
      await expect(member.getByRole('heading', { name: '组织审计看板' })).toHaveCount(0)
      try {
        await replaceRoles(admin, bindingPath, binding.etag, [])
        const [denied, session] = await Promise.all([
          member.waitForResponse(
            (reply) =>
              new URL(reply.url()).pathname === path('organization', org) && reply.status() === 403,
          ),
          member.waitForResponse((reply) => new URL(reply.url()).pathname === '/api/v1/session'),
          member.getByRole('button', { name: '7 天', exact: true }).click(),
        ])
        requireStatus(denied, 403)
        requireStatus(session, 200)
        await expect(member.getByRole('table', { name: '登录统计' })).toHaveCount(0)
        const deniedRead = await member.request.get(`${path('organization', org)}?range=7d`)
        requireStatus(deniedRead, 403)
        expect(await sessionId(member)).toBe(id)
        await restoreRoles(admin, bindingPath, binding)
        const refreshed = await responseFor(member, 'GET', '/session', () =>
          member.getByRole('button', { name: '刷新会话', exact: true }).click(),
        )
        requireStatus(refreshed, 200)
        await read(member, 'organization', org, '30d', () => member.goto('/setup/admin'))
        expect(await sessionId(member)).toBe(id)
      } finally {
        await businessStep(admin, '恢复登录统计测试角色', () =>
          restoreRoles(admin, bindingPath, binding),
        )
      }
    })
  })
})
