import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  selectBusinessOrganization,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus } from './real-org-browser'

type Role = { id: string; name: string; permissions: string[]; owner_organization_id: string }
type Binding = { role_ids: string[]; has_protected_roles: boolean }
type Session = { active_organization_id: string; permissions: string[] }
type OriginalBinding = Awaited<ReturnType<typeof openBinding>>
const permission = 'organization.parameters.read'

async function capture(page: Page, info: TestInfo, name: string) {
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, name)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

async function organization(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  const session = await readJson<Session>(response)
  if (!session.active_organization_id) {
    throw new Error('测试管理员未选择组织')
  }
  return session.active_organization_id
}

async function checkPermission(page: Page, org: string, granted: boolean) {
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  const session = await readJson<Session>(response)
  expect(session.active_organization_id === org).toBe(true)
  expect(session.permissions.includes(permission)).toBe(granted)
  requireStatus(
    await page.request.get(`/api/v1/organizations/${encodeURIComponent(org)}/parameters`),
    granted ? 200 : 403,
  )
}

async function checkMemberLayout(page: Page, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  await page.goto('/organization/members')
  const table = page.getByRole('main').getByRole('table').first()
  await expect(table).toBeVisible()
  await expect(table.locator('tbody tr').first()).toBeVisible()
  await capture(page, info, `role-edit-members-${width}.png`)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const wrapper = document
          .querySelector('[data-slot="sidebar-wrapper"]')
          ?.getBoundingClientRect()
        const main = document.querySelector('main')?.getBoundingClientRect()
        if (!wrapper || !main) {
          return false
        }
        const inset = window.innerWidth >= 768 ? 9 : 0
        return (
          wrapper.right <= window.innerWidth &&
          window.innerWidth - wrapper.right <= 16 &&
          Math.abs(wrapper.right - main.right - inset) <= 1 &&
          document.documentElement.scrollWidth <= window.innerWidth
        )
      }),
    )
    .toBe(true)
  await expect
    .poll(() =>
      table.evaluate((element) => {
        const panel = element.closest('section')
        const main = element.closest('main')
        if (!panel || !main) {
          return false
        }
        const padding = Number.parseFloat(getComputedStyle(main).paddingRight)
        return (
          Math.abs(
            main.getBoundingClientRect().right - padding - panel.getBoundingClientRect().right,
          ) <= 1
        )
      }),
    )
    .toBe(true)
  const borders = await table.evaluate((element) => {
    const visible = (style: CSSStyleDeclaration, side: string) => {
      const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`))
      const color = style.getPropertyValue(`border-${side}-color`)
      return (
        width > 0 &&
        style.getPropertyValue(`border-${side}-style`) !== 'none' &&
        color !== 'transparent' &&
        color !== 'rgba(0, 0, 0, 0)'
      )
    }
    const rows = Array.from(element.querySelectorAll('tr'))
    const cells = rows.map((row) =>
      Array.from(row.querySelectorAll('th, td')).map((cell) => getComputedStyle(cell)),
    )
    const columns = cells.every((row) =>
      row
        .slice(1)
        .every((cell, index) => visible(cell, 'inline-start') || visible(row[index], 'inline-end')),
    )
    const horizontal = cells
      .slice(1)
      .every(
        (row, index) =>
          visible(getComputedStyle(rows[index]), 'bottom') ||
          row.every(
            (cell, column) => visible(cell, 'top') || visible(cells[index][column], 'bottom'),
          ),
      )
    return { columns, horizontal }
  })
  expect(borders).toEqual({ columns: true, horizontal: true })
}

async function checkDialogLayout(page: Page, dialog: Locator, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByLabel('角色名称', { exact: true })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await capture(page, info, `role-edit-dialog-${width}.png`)
}

async function createRole(page: Page, org: string, name: string) {
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '创建角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await dialog.getByLabel('角色名称', { exact: true }).fill(name)
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).check()
  const response = await businessWrite(
    page,
    'POST',
    `/organizations/${encodeURIComponent(org)}/roles`,
    201,
    () => dialog.getByRole('button', { name: '确认创建', exact: true }).click(),
  )
  const role = await readJson<Role>(response)
  expect(role).toMatchObject({ name, owner_organization_id: org, permissions: [permission] })
  await expect(
    page.getByRole('dialog', { name: '角色详情' }).getByText(name, { exact: true }),
  ).toBeVisible()
  return role
}

async function restoreBinding(page: Page, original: OriginalBinding, roleId: string) {
  const response = await page.request.get(original.path)
  requireStatus(response, 200)
  const current = await readJson<Binding>(response)
  if (isDeepStrictEqual([...current.role_ids].sort(), [...original.binding.data.role_ids].sort())) {
    return
  }
  const expected = [...original.binding.data.role_ids, roleId].sort()
  if (!isDeepStrictEqual([...current.role_ids].sort(), expected) || current.has_protected_roles) {
    throw new Error('测试成员角色已被其他操作修改')
  }
  const etag = response.headers().etag
  if (!etag || !/^"[0-9a-f]{64}"$/.test(etag)) {
    throw new Error('成员角色版本无效')
  }
  await replaceRoles(page, original.path, etag, original.binding.data.role_ids)
  const restored = await page.request.get(original.path)
  requireStatus(restored, 200)
  expect((await readJson<Binding>(restored)).role_ids).toEqual(original.binding.data.role_ids)
}

async function editRole(page: Page, org: string, role: Role, name: string, info: TestInfo) {
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await detail.getByRole('button', { name: '编辑角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await expect(dialog.getByLabel('角色名称', { exact: true })).toHaveValue(role.name)
  await checkDialogLayout(page, dialog, info, 1647)
  await checkDialogLayout(page, dialog, info, 320)
  await dialog.getByLabel('角色名称', { exact: true }).fill(name)
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).uncheck()
  await dialog.getByRole('checkbox', { name: '查看字典', exact: true }).check()
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  await expect(dialog.getByText('增加的权限', { exact: true })).toBeVisible()
  await expect(dialog.getByText('移除的权限', { exact: true })).toBeVisible()
  await expect(dialog.getByText('直接关联成员', { exact: true })).toBeVisible()
  await expect(dialog.getByText('1', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1647, height: 900 })
  const response = await businessWrite(
    page,
    'PUT',
    `/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}`,
    200,
    () => dialog.getByRole('button', { name: '确认保存', exact: true }).click(),
  )
  expect(await readJson<Role>(response)).toMatchObject({
    name,
    permissions: ['organization.dictionaries.read'],
  })
  const operation = await response.request().headerValue('idempotency-key')
  if (!operation) {
    throw new Error('编辑操作缺少 ID')
  }
  await expect(detail.getByText(name, { exact: true })).toBeVisible()
  const audit = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/audit-events?operation_id=${encodeURIComponent(operation)}`,
  )
  requireStatus(audit, 200)
  const events = await readJson<{ items: { action: string; target_id: string }[] }>(audit)
  expect(events.items).toHaveLength(1)
  expect(events.items[0]).toMatchObject({ action: 'role.replace', target_id: role.id })
}

test('real organization role editing changes the existing member session', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.KEYLO_E2E_MEMBER_HEALTH_READER !== '1', '需要隔离库的成员读取测试入口')
  test.setTimeout(300_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const org = await organization(admin)
    const original = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
    expect(original.binding.data.role_ids).toEqual(['keylo-console-org-member'])
    expect(original.binding.data.has_protected_roles).toBe(false)
    await withBusinessPage(browser, baseURL, async (member) => {
      await businessLogin(member, 'member')
      await businessStep(admin, '核对成员初始会话权限', () => checkPermission(member, org, false))
      const name = `测试编辑 ${randomUUID()}`
      const role = await businessStep(admin, '创建待编辑角色', () => createRole(admin, org, name))
      try {
        await businessStep(admin, '绑定测试角色并核对会话权限', async () => {
          await replaceRoles(admin, original.path, original.binding.etag, [
            ...original.binding.data.role_ids,
            role.id,
          ])
          await checkPermission(member, org, true)
        })
        await businessStep(admin, '核对成员列表桌面与窄屏布局', async () => {
          await checkMemberLayout(admin, info, 1647)
          await checkMemberLayout(admin, info, 320)
        })
        await admin.setViewportSize({ width: 1647, height: 900 })
        await admin.goto('/organization/roles')
        await admin.getByRole('button', { name: `查看角色详情 ${name}`, exact: true }).click()
        await businessStep(admin, '编辑已绑定角色并核对权限和审计', async () => {
          await editRole(admin, org, role, `${name} 已更新`, info)
          await checkPermission(member, org, false)
        })
      } finally {
        await restoreBinding(admin, original, role.id)
      }
    })
  })
})
