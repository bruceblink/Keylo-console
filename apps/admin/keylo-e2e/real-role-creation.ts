import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles, restoreRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus, responseFor } from './real-org-browser'

const permission = 'organization.parameters.read'
type Role = { id: string; name: string; owner_organization_id: string; permissions: string[] }
type Member = { id: string; name: string }
type Binding = { role_ids: string[]; has_protected_roles: boolean }
type Session = { active_organization_id: string; permissions: string[] }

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
  const organization = (await readJson<Session>(response)).active_organization_id
  if (!organization) {
    throw new Error('测试管理员未选择组织')
  }
  return organization
}

async function checkCreateLayout(page: Page, dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('heading', { name: '创建角色', exact: true })).toBeInViewport({
    ratio: 1,
  })
  await expect(dialog.getByLabel('角色名称', { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: '确认创建', exact: true })).toBeInViewport({
    ratio: 1,
  })
  const layout = await dialog.evaluate((element) => ({
    height: element.clientHeight,
    content: element.scrollHeight,
    scrollTop: element.scrollTop,
  }))
  expect(layout.content).toBeLessThanOrEqual(layout.height + 2)
  expect(layout.scrollTop).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

async function createRole(page: Page, org: string, name: string, info: TestInfo) {
  await page.setViewportSize({ width: 1647, height: 900 })
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '创建角色', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('角色名称', { exact: true }).fill(name)
  const permissionCheckbox = dialog.getByRole('checkbox', { name: '查看参数', exact: true })
  await permissionCheckbox.check()
  await checkCreateLayout(page, dialog)
  await capture(page, info, 'role-create-desktop.png')
  await permissionCheckbox.uncheck()
  await page.setViewportSize({ width: 320, height: 800 })
  await permissionCheckbox.check()
  await checkCreateLayout(page, dialog)
  await capture(page, info, 'role-create-320.png')
  const response = await responseFor(
    page,
    'POST',
    `/organizations/${encodeURIComponent(org)}/roles`,
    () => dialog.getByRole('button', { name: '确认创建' }).click(),
  )
  requireStatus(response, 201)
  const role = await readJson<Role>(response)
  expect(role).toMatchObject({ name, owner_organization_id: org, permissions: [permission] })
  const operation = await response.request().headerValue('idempotency-key')
  if (!operation) {
    throw new Error('创建操作缺少 ID')
  }
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await expect(detail.getByText(name, { exact: true })).toBeVisible()
  return { role, operation, detail }
}

async function associated(page: Page, org: string, role: Role) {
  const response = await responseFor(
    page,
    'GET',
    `/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}/members`,
    () => page.getByRole('link', { name: '查看关联成员' }).click(),
  )
  requireStatus(response, 200)
  return readJson<{ items: Member[] }>(response)
}

async function checkSession(page: Page, org: string, granted: boolean) {
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  const session = await readJson<Session>(response)
  expect(session.active_organization_id === org).toBe(true)
  expect(session.permissions.includes(permission)).toBe(granted)
  const parameters = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/parameters`,
  )
  requireStatus(parameters, granted ? 200 : 403)
}

async function changeRole(page: Page, org: string, member: Member, name: string, granted: boolean) {
  const row = page.getByRole('row').filter({ hasText: member.name })
  await row.getByRole('button', { name: '管理角色' }).click()
  const checkbox = page.getByRole('checkbox', { name, exact: true })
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

async function restoreBinding(
  page: Page,
  original: Awaited<ReturnType<typeof openBinding>>,
  roleId: string,
) {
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

test('real organization role creation and assignment', async ({ browser, baseURL }, info) => {
  test.skip(process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1', '需要隔离库的成员读取测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await currentOrganization(admin)
    const original = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
    expect(original.binding.data.role_ids).toEqual(['keylo-console-org-member'])
    expect(original.binding.data.has_protected_roles).toBe(false)
    const member = {
      id: original.binding.data.member_id,
      name: required('KEYLO_E2E_MEMBER_USERNAME'),
    }
    const name = `测试角色 ${randomUUID()}`
    await withBusinessPage(browser, baseURL, async (ordinary) => {
      await businessLogin(ordinary, 'member')
      await checkSession(ordinary, org, false)
      let role: Role | undefined
      try {
        await businessStep(admin, '创建无人绑定的组织角色', async () => {
          const result = await createRole(admin, org, name, info)
          role = result.role
          const audit = await admin.request.get(
            `/api/v1/organizations/${encodeURIComponent(org)}/audit-events?operation_id=${encodeURIComponent(result.operation)}`,
          )
          requireStatus(audit, 200)
          const events = await readJson<{ items: { action: string; target_id: string }[] }>(audit)
          expect(events.items).toHaveLength(1)
          expect(events.items[0]).toMatchObject({
            action: 'role.create',
            target_id: result.role.id,
          })
          expect((await associated(admin, org, result.role)).items).toHaveLength(0)
          await admin.getByRole('link', { name: '清除筛选' }).click()
          await expect(admin.getByRole('row').filter({ hasText: member.name })).toBeVisible()
        })
        if (!role) {
          throw new Error('角色创建结果不可用')
        }
        const created = role
        await businessStep(admin, '授予角色并核对原会话权限', async () => {
          await admin.setViewportSize({ width: 1647, height: 900 })
          await changeRole(admin, org, member, name, true)
          await checkSession(ordinary, org, true)
        })
        await businessStep(admin, '撤销角色并核对原会话权限', async () => {
          await changeRole(admin, org, member, name, false)
          await checkSession(ordinary, org, false)
          await admin.goto('/organization/roles')
          await admin.getByRole('button', { name: `查看角色详情 ${name}`, exact: true }).click()
          await expect(admin.getByRole('dialog', { name: '角色详情' })).toBeVisible()
          expect((await associated(admin, org, created)).items).toHaveLength(0)
        })
      } finally {
        if (role) {
          await restoreBinding(admin, original, role.id)
        } else {
          await restoreRoles(admin, original.path, original.binding)
        }
      }
    })
  })
})
