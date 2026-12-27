import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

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

const roleId = 'keylo-e2e-owned-parameter-reader'
const memberRole = 'keylo-console-org-member'
const permission = 'organization.parameters.read'
const roleName = '参数查看员'
type Member = { id: string; name: string }
type Binding = { member_id: string; role_ids: string[]; has_protected_roles: boolean }
type Session = { active_organization_id: string; permissions: string[] }

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function selectOrganization(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  return (await readJson<Session>(response)).active_organization_id
}

function rolePath(org: string) {
  return `/organizations/${encodeURIComponent(org)}/roles/${roleId}`
}

async function openRole(page: Page, org: string) {
  await page.goto('/organization/roles')
  const trigger = page.getByRole('button', { name: `查看角色详情 ${roleName}`, exact: true })
  await expect(trigger).toBeVisible()
  const response = await responseFor(page, 'GET', rolePath(org), () => trigger.press('Enter'))
  requireStatus(response, 200)
  const role = await readJson<{
    id: string
    name: string
    owner_organization_id: string
    permissions: string[]
  }>(response)
  expect(role).toMatchObject({
    id: roleId,
    name: roleName,
    owner_organization_id: org,
    permissions: [permission],
  })
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect(drawer.getByText('本组织自定义', { exact: true })).toBeVisible()
  return { drawer, trigger }
}

async function openMembers(page: Page, org: string) {
  const response = await responseFor(page, 'GET', `${rolePath(org)}/members`, () =>
    page.getByRole('link', { name: '查看关联成员' }).click(),
  )
  requireStatus(response, 200)
  await expect(page.getByText(`关联角色：${roleName}`, { exact: true })).toBeVisible()
  return readJson<{ items: Member[] }>(response)
}

async function checkMemberSession(page: Page, org: string, granted: boolean) {
  const session = await page.request.get('/api/v1/session')
  requireStatus(session, 200)
  const data = await readJson<Session>(session)
  expect(data.active_organization_id === org).toBe(true)
  expect(data.permissions.includes(permission)).toBe(granted)
  const parameters = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/parameters`,
  )
  requireStatus(parameters, granted ? 200 : 403)
}

async function changeRole(page: Page, org: string, member: Member, granted: boolean) {
  const row = page.getByRole('row').filter({ hasText: member.name })
  await row.getByRole('button', { name: '管理角色' }).click()
  const checkbox = page.getByRole('checkbox', { name: roleName, exact: true })
  await expect(checkbox).toBeChecked({ checked: !granted })
  await checkbox.setChecked(granted)
  await page.getByRole('button', { name: '核对变更' }).click()
  const response = await responseFor(
    page,
    'PUT',
    `/organizations/${encodeURIComponent(org)}/members/${encodeURIComponent(member.id)}/roles`,
    () => page.getByRole('button', { name: '确认变更' }).click(),
  )
  requireStatus(response, 200)
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
}

async function restoreOwnedRole(page: Page, original: Awaited<ReturnType<typeof openBinding>>) {
  const response = await page.request.get(original.path)
  requireStatus(response, 200)
  const current = await readJson<Binding>(response)
  const expected = [...original.binding.data.role_ids, roleId].sort()
  if (isDeepStrictEqual([...current.role_ids].sort(), expected)) {
    const etag = response.headers().etag
    if (!etag || current.has_protected_roles) {
      throw new Error('测试角色版本或保护状态异常')
    }
    await replaceRoles(page, original.path, etag, original.binding.data.role_ids)
  } else if (!isDeepStrictEqual(current.role_ids, original.binding.data.role_ids)) {
    throw new Error('成员角色已被其他操作修改')
  }
  await restoreRoles(page, original.path, original.binding)
}

test('real owned organization role assignment and revocation', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1', '需要隔离库的成员读取测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await selectOrganization(admin)
    const original = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
    expect(original.binding.data.role_ids).toEqual([memberRole])
    expect(original.binding.data.has_protected_roles).toBe(false)
    const member: Member = {
      id: original.binding.data.member_id,
      name: required('KEYLO_E2E_MEMBER_USERNAME'),
    }
    await withBusinessPage(browser, baseURL, async (ordinary) => {
      await businessLogin(ordinary, 'member')
      await checkMemberSession(ordinary, org, false)
      try {
        await businessStep(admin, '查看未绑定角色和空列表', async () => {
          const { drawer } = await openRole(admin, org)
          await admin.setViewportSize({ width: 1647, height: 900 })
          await capture(admin, info, 'owned-role-desktop.png')
          await admin.setViewportSize({ width: 320, height: 800 })
          expect(
            await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          ).toBe(true)
          await expect(drawer.getByRole('link', { name: '查看关联成员' })).toBeVisible()
          await capture(admin, info, 'owned-role-320.png')
          const empty = await openMembers(admin, org)
          expect(empty.items).toHaveLength(0)
          await expect(admin.getByText('暂无关联成员。', { exact: true })).toBeVisible()
          await admin.setViewportSize({ width: 1647, height: 900 })
          await admin.getByRole('link', { name: '清除筛选' }).click()
          await expect(admin).toHaveURL(/\/organization\/members$/)
          await expect(admin.getByRole('row').filter({ hasText: member.name })).toBeVisible()
        })
        await businessStep(admin, '分配角色并核对原会话和关联成员', async () => {
          await changeRole(admin, org, member, true)
          await checkMemberSession(ordinary, org, true)
          await openRole(admin, org)
          const assigned = await openMembers(admin, org)
          expect(assigned.items.map((item) => item.id)).toEqual([member.id])
          await capture(admin, info, 'owned-members-desktop.png')
          await admin.setViewportSize({ width: 320, height: 800 })
          expect(
            await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          ).toBe(true)
          await capture(admin, info, 'owned-members-320.png')
        })
        await businessStep(admin, '撤销角色并核对权限和空列表', async () => {
          await admin.setViewportSize({ width: 1647, height: 900 })
          await changeRole(admin, org, member, false)
          await checkMemberSession(ordinary, org, false)
          await expect(admin.getByText('暂无关联成员。', { exact: true })).toBeVisible()
          await openRole(admin, org)
          expect((await openMembers(admin, org)).items).toHaveLength(0)
        })
      } finally {
        await restoreOwnedRole(admin, original)
      }
    })
  })
})
