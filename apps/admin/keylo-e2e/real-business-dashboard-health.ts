import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type Request, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus } from './real-org-browser'

type Members = {
  items: { status: 'active' | 'disabled' }[]
  pagination: { total: number; total_pages: number }
}
type Health = {
  scope: 'organization' | 'platform'
  organization_id?: string
  members?: { active: number; total: number; activation_rate: number | null }
  database?: string
  cache?: string
  notification_reach: string
  webhook_delivery: string
}

const platformPath = '/api/v1/platform/dashboard/health'
const orgPath = (org: string) => `/api/v1/organizations/${org}/dashboard/health`
const summary = (page: Page) => page.locator('summary').filter({ hasText: '健康诊断' })

async function selectOrg(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function healthResponse(page: Page, path: string, action: () => Promise<unknown>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === path,
    ),
    action(),
  ])
  expect(response.status()).toBe(200)
  expect(new URL(response.url()).search).toBe('')
  return readJson<Health>(response)
}

async function openCollapsed(page: Page) {
  const requests: string[] = []
  const watch = (request: Request) => {
    if (new URL(request.url()).pathname.endsWith('/dashboard/health')) {
      requests.push(request.url())
    }
  }
  page.on('request', watch)
  try {
    await page.goto('/setup/admin')
    await expect(summary(page)).toBeVisible()
    await expect(page.locator('details').filter({ has: summary(page) })).not.toHaveAttribute(
      'open',
      '',
    )
    expect(requests).toHaveLength(0)
  } finally {
    page.off('request', watch)
  }
}

async function memberCounts(page: Page, org: string) {
  const response = await page.request.get(
    `/api/v1/organizations/${org}/members?page=1&page_size=100`,
  )
  expect(response.status()).toBe(200)
  const data = await readJson<Members>(response)
  expect(data.pagination.total_pages).toBeLessThanOrEqual(1)
  return {
    total: data.pagination.total,
    active: data.items.filter((m) => m.status === 'active').length,
  }
}

async function checkUnavailable(page: Page) {
  await expect(
    page.getByRole('region', { name: '近 7 天站内通知写入' }).getByText('不可用', { exact: true }),
  ).toBeVisible()
  const webhook = page
    .locator('dl > div')
    .filter({ has: page.getByText('回调交付', { exact: true }) })
  await expect(webhook.getByText('不可用', { exact: true })).toBeVisible()
}

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await summary(page).evaluate((element) =>
    element.parentElement?.scrollIntoView({ block: 'center' }),
  )
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function checkMemberHealth(page: Page, org: string) {
  const counts = await memberCounts(page, org)
  await openCollapsed(page)
  await summary(page).focus()
  const data = await healthResponse(page, orgPath(org), () => summary(page).press('Enter'))
  expect(data).toMatchObject({
    scope: 'organization',
    organization_id: org,
    members: counts,
    notification_reach: 'unavailable',
    webhook_delivery: 'unavailable',
  })
  const rate = counts.total ? counts.active / counts.total : null
  expect(data.members?.activation_rate).toBe(rate)
  if (rate !== null) {
    await expect(
      page.getByText(
        new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 }).format(rate),
        { exact: true },
      ),
    ).toBeVisible()
  }
  await expect(
    page.getByText(`已启用 ${counts.active} / 共 ${counts.total} 位成员`, { exact: true }),
  ).toBeVisible()
  await checkUnavailable(page)
  await healthResponse(page, orgPath(org), () =>
    page.getByRole('button', { name: '刷新诊断', exact: true }).click(),
  )
}

async function revokeAndRestore(member: Page, admin: Page, org: string) {
  await selectBusinessOrganization(admin, required('KEYLO_E2E_ORGANIZATION'))
  const { path, binding } = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
  expect(binding.data.role_ids).toEqual(['keylo-console-org-member'])
  expect(binding.data.has_protected_roles).toBe(false)
  try {
    await replaceRoles(admin, path, binding.etag, [])
    const [denied, session] = await Promise.all([
      member.waitForResponse(
        (r) => new URL(r.url()).pathname === orgPath(org) && r.status() === 403,
      ),
      member.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/session'),
      member.getByRole('button', { name: '刷新诊断', exact: true }).click(),
    ])
    requireStatus(denied, 403)
    requireStatus(session, 200)
    await expect(member.getByText('成员启用率', { exact: true })).toHaveCount(0)
    expect((await member.request.get(orgPath(org))).status()).toBe(403)
    await restoreRoles(admin, path, binding)
    const refreshed = member.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/session')
    await member.getByRole('button', { name: '刷新会话', exact: true }).click()
    requireStatus(await refreshed, 200)
    await expect(summary(member)).toBeVisible()
    await healthResponse(member, orgPath(org), () => summary(member).press('Enter'))
    await expect(member.getByText('成员启用率', { exact: true })).toBeVisible()
  } finally {
    await restoreRoles(admin, path, binding)
  }
}

test('real D4 organization health and permission revocation', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(
    process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1',
    'requires isolated member health reader',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (member) => {
    await businessLogin(member, 'member')
    const org = await selectOrg(member)
    await businessStep(member, '核对成员健康诊断', () => checkMemberHealth(member, org))
    await capture(member, info, 'd4-member-health-desktop.png')
    await member.setViewportSize({ width: 320, height: 740 })
    expect(
      await member.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)
    await capture(member, info, 'd4-member-health-320.png')
    await member.setViewportSize({ width: 1440, height: 900 })
    await businessStep(member, '验证成员诊断撤权和恢复', () =>
      withBusinessPage(browser, baseURL, async (admin) => {
        await businessLogin(admin, 'admin')
        await revokeAndRestore(member, admin, org)
      }),
    )
  })
})

test('real D4 platform health scope', async ({ browser, baseURL }, info) => {
  test.skip(
    process.env.KEYLO_E2E_PLATFORM_AUDIT !== '1',
    'requires isolated platform and organization reader',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    const org = await selectOrg(page)
    await openCollapsed(page)
    const organization = await healthResponse(page, orgPath(org), () =>
      summary(page).press('Enter'),
    )
    expect(organization).toMatchObject({ scope: 'organization', organization_id: org })
    await expect(page.getByText('成员启用率', { exact: true })).toBeVisible()
    const platform = await healthResponse(page, platformPath, () =>
      page.getByRole('button', { name: '平台', exact: true }).click(),
    )
    expect(platform).toMatchObject({
      scope: 'platform',
      database: 'ready',
      cache: 'disabled',
      notification_reach: 'unavailable',
      webhook_delivery: 'unavailable',
    })
    await expect(page.getByText('成员启用率', { exact: true })).toHaveCount(0)
    await expect(page.getByText('数据库连接', { exact: true })).toBeVisible()
    await expect(
      page.locator('dl > div').filter({ hasText: '缓存连接' }).getByText('未启用', { exact: true }),
    ).toBeVisible()
    await checkUnavailable(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await capture(page, info, 'd4-platform-health-light.png')
    await page.getByRole('button', { name: '切换到深色模式', exact: true }).click()
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'))
    await page.setViewportSize({ width: 320, height: 740 })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)
    await capture(page, info, 'd4-platform-health-dark-320.png')
    const restored = await healthResponse(page, orgPath(org), () =>
      page.getByRole('button', { name: '组织', exact: true }).click(),
    )
    expect(restored).toMatchObject({ scope: 'organization', organization_id: org })
    await expect(page.getByText('数据库连接', { exact: true })).toHaveCount(0)
    await expect(page.getByText('成员启用率', { exact: true })).toBeVisible()
  })
})
