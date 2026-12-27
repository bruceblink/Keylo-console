import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test, type Page, type Request, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus, responseFor } from './real-org-browser'

const roleId = 'keylo-console-org-member'
type Member = { id: string; name: string; user_id: string; status: string }
type Session = { active_organization_id: string; organizations: { id: string }[] }

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function currentOrganization(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  const session = await readJson<Session>(response)
  if (!session.active_organization_id || session.organizations.length < 2) {
    throw new Error('测试管理员需要两个组织')
  }
  return session.active_organization_id
}

function rolePath(org: string) {
  return `/organizations/${encodeURIComponent(org)}/roles/${roleId}`
}

function filteredPath(org: string) {
  return `/organization/members?${new URLSearchParams({ organization_id: org, role_id: roleId })}`
}

async function openRole(page: Page, org: string) {
  await page.goto('/organization/roles')
  const trigger = page.getByRole('button', { name: '查看角色详情 普通成员', exact: true })
  const response = await responseFor(page, 'GET', rolePath(org), () => trigger.press('Enter'))
  requireStatus(response, 200)
  const role = await readJson<{ id: string; name: string; permissions: string[] }>(response)
  expect(role.id === roleId && role.name === 'organization_member').toBe(true)
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect(drawer.getByText(roleId, { exact: true })).toBeVisible()
  return { drawer, trigger }
}

async function openMembers(page: Page, org: string) {
  const response = await responseFor(page, 'GET', `${rolePath(org)}/members`, () =>
    page.getByRole('link', { name: '查看关联成员' }).click(),
  )
  requireStatus(response, 200)
  await expect(page.getByText('关联角色：普通成员', { exact: true })).toBeVisible()
  await expect(page.getByText('仅显示直接拥有此角色的组织成员。', { exact: true })).toBeVisible()
  const query = new URL(page.url()).searchParams
  expect(query.get('organization_id') === org && query.get('role_id') === roleId).toBe(true)
  return readJson<{ items: Member[] }>(response)
}

async function changeMember(page: Page, org: string, member: Member, enabled: boolean) {
  const row = page.getByRole('row').filter({ hasText: member.name })
  await row.getByRole('button', { name: '管理角色' }).click()
  const checkbox = page.getByRole('checkbox', { name: '普通成员', exact: true })
  await expect(checkbox).toBeChecked({ checked: !enabled })
  await checkbox.setChecked(enabled)
  await page.getByRole('button', { name: '核对变更' }).click()
  const refreshed = page.waitForResponse(
    (reply) =>
      reply.request().method() === 'GET' &&
      new URL(reply.url()).pathname === `/api/v1${rolePath(org)}/members`,
  )
  const response = await responseFor(
    page,
    'PUT',
    `/organizations/${encodeURIComponent(org)}/members/${encodeURIComponent(member.id)}/roles`,
    () => page.getByRole('button', { name: '确认变更' }).click(),
  )
  requireStatus(response, 200)
  const result = await refreshed
  requireStatus(result, 200)
  const data = await readJson<{ items: Member[] }>(result)
  expect(data.items.some((item) => item.id === member.id)).toBe(enabled)
  if (!enabled) {
    expect(data.items).toHaveLength(0)
  }
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  if (!enabled && data.items.length === 0) {
    await expect(page.getByText('暂无关联成员。', { exact: true })).toBeVisible()
  }
}

async function verifyDenied(page: Page, org: string) {
  let reads = 0
  const watch = (request: Request) => {
    const path = new URL(request.url()).pathname
    if (
      path.startsWith(`/api/v1/organizations/${org}/roles/`) ||
      path === `/api/v1/organizations/${org}/members`
    ) {
      reads++
    }
  }
  page.on('request', watch)
  try {
    await page.goto(filteredPath(org))
    await expect(page.getByRole('link', { name: '清除筛选' })).toBeVisible()
    expect(reads).toBe(0)
    const response = await page.request.get(`/api/v1${rolePath(org)}/members`)
    expect(response.status()).toBe(403)
  } finally {
    page.off('request', watch)
  }
}

test('real organization role detail and direct member management', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1', '需要隔离库的成员读取测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await currentOrganization(admin)
    const binding = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
    expect(binding.binding.data.role_ids).toEqual([roleId])
    expect(binding.binding.data.has_protected_roles).toBe(false)
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      const response = await member.request.get('/api/v1/session')
      requireStatus(response, 200)
      const session = await readJson<Session>(response)
      if (session.active_organization_id !== org) {
        await selectBusinessOrganization(member, required('KEYLO_E2E_ORGANIZATION'))
      }
      await verifyDenied(member, org)
    })
    try {
      const { drawer, trigger } = await openRole(admin, org)
      await admin.setViewportSize({ width: 1647, height: 900 })
      await capture(admin, info, 'role-detail-desktop.png')
      await admin.setViewportSize({ width: 320, height: 800 })
      expect(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await expect(drawer.getByRole('link', { name: '查看关联成员' })).toBeVisible()
      await capture(admin, info, 'role-detail-320.png')
      await admin.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      await trigger.press('Enter')
      const members = await openMembers(admin, org)
      expect(members.items).toHaveLength(1)
      const member = members.items.find(
        (item) => item.name === required('KEYLO_E2E_MEMBER_USERNAME'),
      )
      if (!member) {
        throw new Error('角色关联成员不可见')
      }
      await capture(admin, info, 'role-members-320.png')
      await admin.setViewportSize({ width: 1647, height: 900 })
      await capture(admin, info, 'role-members-desktop.png')
      await changeMember(admin, org, member, false)
      await expect(admin.getByRole('row').filter({ hasText: member.name })).toHaveCount(0)
      await expect(admin.getByText('关联角色：普通成员', { exact: true })).toBeVisible()
      const clearFilter = admin.getByRole('link', { name: '清除筛选' })
      await expect(clearFilter).toBeFocused()
      await clearFilter.click()
      await expect(admin).toHaveURL(/\/organization\/members$/)
      const row = admin.getByRole('row').filter({ hasText: member.name })
      await expect(row).toBeVisible()
      await row.getByRole('button', { name: '管理角色' }).click()
      await admin.getByRole('checkbox', { name: '普通成员', exact: true }).check()
      await admin.getByRole('button', { name: '核对变更' }).click()
      const restored = await responseFor(
        admin,
        'PUT',
        `/organizations/${encodeURIComponent(org)}/members/${encodeURIComponent(member.id)}/roles`,
        () => admin.getByRole('button', { name: '确认变更' }).click(),
      )
      requireStatus(restored, 200)
      await expect(admin.getByText('角色已更新', { exact: true })).toBeVisible()
      await openRole(admin, org)
      const after = await openMembers(admin, org)
      expect(after.items.some((item) => item.id === member.id)).toBe(true)
    } finally {
      await restoreRoles(admin, binding.path, binding.binding)
    }
  })
})
