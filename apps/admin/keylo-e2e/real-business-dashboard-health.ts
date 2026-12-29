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
  observed_at: string
  members?: { active: number; total: number; activation_rate: number | null }
  database?: string
  cache?: string
  notification_reach:
    | 'unavailable'
    | {
        basis: 'inbox_recipient_records'
        window_start: string
        recorded_publications: number
        recipient_records: number
      }
  webhook_delivery: string
}

const platformPath = '/api/v1/platform/dashboard/health'
const orgPath = (org: string) => `/api/v1/organizations/${org}/dashboard/health`
const summary = (page: Page) => page.locator('summary').filter({ hasText: '健康诊断' })

async function selectOrg(page: Page, name = required('KEYLO_E2E_ORGANIZATION')) {
  await selectBusinessOrganization(page, name)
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

const inboxCard = (page: Page) => page.getByRole('region', { name: '近 7 天站内通知写入' })

async function checkWebhookUnavailable(page: Page) {
  const webhook = page
    .locator('dl > div')
    .filter({ has: page.getByText('回调交付', { exact: true }) })
  await expect(webhook.getByText('不可用', { exact: true })).toBeVisible()
}

async function checkUnavailable(page: Page) {
  await expect(inboxCard(page).getByText('不可用', { exact: true })).toBeVisible()
  await checkWebhookUnavailable(page)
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
  await refreshHealth(page, org)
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
      webhook_delivery: 'unavailable',
    })
    await expect(page.getByText('成员启用率', { exact: true })).toHaveCount(0)
    await expect(page.getByText('数据库连接', { exact: true })).toBeVisible()
    await expect(
      page.locator('dl > div').filter({ hasText: '缓存连接' }).getByText('未启用', { exact: true }),
    ).toBeVisible()
    const inbox = platform.notification_reach
    if (inbox === 'unavailable') {
      await checkUnavailable(page)
    } else {
      await checkInboxCounts(page, platform, [inbox.recorded_publications, inbox.recipient_records])
    }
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

type InboxCounts = [publications: number, recipients: number]
type ScopeCounts = {
  platform: InboxCounts
  organization: InboxCounts
  otherOrganization: InboxCounts
}

async function openOrganizationHealth(page: Page, org: string) {
  await openCollapsed(page)
  const data = await healthResponse(page, orgPath(org), () => summary(page).press('Enter'))
  expect(data).toMatchObject({ scope: 'organization', organization_id: org })
  return data
}

async function checkInboxCounts(page: Page, data: Health, counts: InboxCounts) {
  const [publications, recipients] = counts
  expect(data.webhook_delivery).toBe('unavailable')
  const metric = data.notification_reach
  if (metric === 'unavailable') {
    throw new Error('缺少站内收件统计')
  }
  expect(metric).toMatchObject({
    basis: 'inbox_recipient_records',
    recorded_publications: publications,
    recipient_records: recipients,
  })
  expect(Date.parse(data.observed_at) - Date.parse(metric.window_start)).toBe(7 * 86_400_000)
  await expect(inboxCard(page).locator('dd')).toHaveText([
    publications.toLocaleString('zh-CN'),
    recipients.toLocaleString('zh-CN'),
  ])
  if (publications === 0) {
    await expect(inboxCard(page).getByText('近 7 天没有已记录的公告发布。')).toBeVisible()
  }
  await checkWebhookUnavailable(page)
}

function refreshHealth(page: Page, org: string) {
  return healthResponse(page, orgPath(org), () =>
    page.getByRole('button', { name: '刷新诊断', exact: true }).click(),
  )
}

test('real inbox health metrics obey scope and permission changes', async ({
  browser,
  baseURL,
}) => {
  test.skip(process.env.KEYLO_E2E_INBOX_HEALTH !== '1', '需要隔离库的站内收件统计数据')
  test.setTimeout(300_000)
  const counts: ScopeCounts = JSON.parse(required('KEYLO_E2E_INBOX_HEALTH_COUNTS'))
  // 三个范围的数据必须能区分，才能发现串入其他范围的计数。
  expect(new Set(Object.values(counts).map((pair) => pair.join(','))).size).toBe(3)
  expect(counts.organization[1]).toBeGreaterThan(0)

  await withBusinessPage(browser, baseURL, async (platform) => {
    await businessLogin(platform, 'platform')
    await businessStep(platform, '核对平台与组织收件统计隔离', async () => {
      const org = await selectOrg(platform)
      await checkInboxCounts(
        platform,
        await openOrganizationHealth(platform, org),
        counts.organization,
      )
      const data = await healthResponse(platform, platformPath, () =>
        platform.getByRole('button', { name: '平台', exact: true }).click(),
      )
      expect(data).toMatchObject({ scope: 'platform', database: 'ready' })
      await checkInboxCounts(platform, data, counts.platform)
    })
  })

  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await selectOrg(admin)
    await businessStep(admin, '核对组织切换及旧组织数据隔离', async () => {
      await checkInboxCounts(admin, await openOrganizationHealth(admin, org), counts.organization)
      const other = await selectOrg(admin, required('KEYLO_E2E_INBOX_HEALTH_OTHER_ORGANIZATION'))
      expect(other).not.toBe(org)
      await checkInboxCounts(
        admin,
        await openOrganizationHealth(admin, other),
        counts.otherOrganization,
      )
      requireStatus(await admin.request.get(orgPath(org)), 404)
      await selectOrg(admin)
    })

    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      await businessStep(member, '核对撤去公告读取权限后原会话清除统计', async () => {
        expect(await selectOrg(member)).toBe(org)
        await checkInboxCounts(
          member,
          await openOrganizationHealth(member, org),
          counts.organization,
        )
        requireStatus(await member.request.get(platformPath), 403)

        const { path, binding } = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
        const role = required('KEYLO_E2E_INBOX_HEALTH_ANNOUNCEMENT_ROLE')
        expect(binding.data.has_protected_roles).toBe(false)
        expect(binding.data.role_ids).toContain(role)
        const remaining = binding.data.role_ids.filter((id) => id !== role)
        expect(remaining.length).toBeGreaterThan(0)
        try {
          await replaceRoles(admin, path, binding.etag, remaining)
          const data = await refreshHealth(member, org)
          expect(data).toMatchObject({
            scope: 'organization',
            organization_id: org,
            notification_reach: 'unavailable',
          })
          await expect(member.getByText('成员启用率', { exact: true })).toBeVisible()
          await checkUnavailable(member)
          await expect(inboxCard(member).locator('dd')).toHaveCount(0)
        } finally {
          await restoreRoles(admin, path, binding, remaining)
        }
        await checkInboxCounts(member, await refreshHealth(member, org), counts.organization)
      })
    })
  })
})
