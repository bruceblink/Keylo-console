import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus, responseFor } from './real-org-browser'

type Member = { id: string; user_id: string; name: string; status: 'active' | 'disabled' }
type Session = { active_organization_id: string; organizations: { id: string }[] }

function memberPath(org: string, id: string) {
  return `/organizations/${encodeURIComponent(org)}/members/${encodeURIComponent(id)}`
}

async function organizationId(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const id = await page.getByLabel('当前组织', { exact: true }).inputValue()
  if (!id) {
    throw new Error('缺少测试组织')
  }
  return id
}

async function ownMember(page: Page, org: string): Promise<Member> {
  const response = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/members?page=1&page_size=100`,
  )
  requireStatus(response, 200)
  const list = await readJson<{ items: Member[]; pagination: { total_pages: number } }>(response)
  expect(list.pagination.total_pages).toBeLessThanOrEqual(1)
  const member = list.items.find((item) => item.name === required('KEYLO_E2E_MEMBER_USERNAME'))
  if (!member) {
    throw new Error('测试成员不在当前组织列表中')
  }
  return member
}

async function openMember(page: Page, org: string, member: Member) {
  await page.goto('/organization/members')
  const trigger = page.getByRole('button', { name: `查看成员详情 ${member.name}`, exact: true })
  const response = await responseFor(page, 'GET', memberPath(org, member.id), () => trigger.click())
  requireStatus(response, 200)
  const detail = await readJson<Member>(response)
  expect(Object.keys(detail).sort()).toEqual(['id', 'name', 'status', 'user_id'])
  expect(detail).toEqual(member)
  expect(new URL(response.url()).search).toBe('')
  const drawer = page.getByRole('dialog', { name: '成员详情' })
  await expect(drawer.getByText(member.name, { exact: true })).toBeVisible()
  await expect(drawer.getByText(member.id, { exact: true })).toBeVisible()
  await expect(drawer.getByText(member.user_id, { exact: true })).toBeVisible()
  await expect(
    drawer.getByText(member.status === 'active' ? '有效' : '已停用', { exact: true }),
  ).toBeVisible()
  return { drawer, trigger }
}

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function checkForeignOrganization(admin: Page, member: Page, org: string, id: string) {
  const session = await admin.request.get('/api/v1/session')
  requireStatus(session, 200)
  const identity = await readJson<Session>(session)
  const foreign = identity.organizations.find((item) => item.id !== org)
  if (!foreign) {
    throw new Error('测试管理员缺少第二个组织')
  }
  const response = await member.request.get(`/api/v1${memberPath(foreign.id, id)}`)
  requireStatus(response, 404)
}

async function revokeAndRestore(member: Page, admin: Page, org: string, own: Member) {
  const { path, binding } = await openBinding(admin, own.name)
  expect(binding.data.role_ids).toEqual(['keylo-console-org-member'])
  expect(binding.data.has_protected_roles).toBe(false)
  try {
    await replaceRoles(admin, path, binding.etag, [])
    const denied = member.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/v1${memberPath(org, own.id)}` &&
        response.status() === 403,
    )
    const session = member.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/session',
    )
    await member.getByRole('button', { name: '刷新详情' }).click()
    requireStatus(await denied, 403)
    requireStatus(await session, 200)
    await expect(member.getByRole('dialog', { name: '成员详情' })).toHaveCount(0)
    await expect(member.getByText(own.user_id, { exact: true })).toHaveCount(0)
    requireStatus(await member.request.get(`/api/v1${memberPath(org, own.id)}`), 403)
    await restoreRoles(admin, path, binding)
    await member.goto('/setup/account')
    const refreshed = await responseFor(member, 'GET', '/session', () =>
      member.getByRole('button', { name: '刷新会话', exact: true }).click(),
    )
    requireStatus(refreshed, 200)
    await openMember(member, org, own)
  } finally {
    await restoreRoles(admin, path, binding)
  }
}

test('real organization member detail and permission recovery', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(
    process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1',
    'requires isolated member reader fixture',
  )
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (member) => {
    await businessLogin(member, 'member')
    const org = await organizationId(member)
    const own = await ownMember(member, org)
    const { drawer, trigger } = await openMember(member, org, own)
    await capture(member, info, 'member-detail-desktop.png')
    await member.setViewportSize({ width: 320, height: 740 })
    expect(
      await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await expect(drawer).toBeVisible()
    await expect
      .poll(() => drawer.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
    await Promise.all(
      [own.name, own.id, own.user_id].map(async (value) => {
        const field = drawer.getByText(value, { exact: true })
        await expect(field).toBeVisible()
        expect(await field.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
          true,
        )
      }),
    )
    await capture(member, info, 'member-detail-320.png')
    await member.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await member.setViewportSize({ width: 1440, height: 900 })
    await trigger.click()
    await expect(drawer).toBeVisible()
    await withBusinessPage(browser, baseURL, async (admin) => {
      await businessLogin(admin, 'admin')
      await organizationId(admin)
      await businessStep(member, '核对跨组织成员详情拒绝', () =>
        checkForeignOrganization(admin, member, org, own.id),
      )
      await businessStep(member, '核对成员详情撤权与恢复', () =>
        revokeAndRestore(member, admin, org, own),
      )
    })
  })
})
