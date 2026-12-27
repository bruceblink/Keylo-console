import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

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

type Role = {
  id: string
  name: string
  status: 'active' | 'disabled'
  permissions: string[]
  owner_organization_id: string
}
type Session = { active_organization_id: string; permissions: string[] }
type Binding = { role_ids: string[]; has_protected_roles: boolean }
const permission = 'organization.parameters.read'

async function organization(page: Page) {
  await selectBusinessOrganization(page, required('KEYLO_E2E_ORGANIZATION'))
  const response = await page.request.get('/api/v1/session')
  requireStatus(response, 200)
  return (await readJson<Session>(response)).active_organization_id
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
  expect(role).toMatchObject({
    name,
    status: 'active',
    owner_organization_id: org,
    permissions: [permission],
  })
  return role
}

async function openRole(page: Page, name: string) {
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: `查看角色详情 ${name}`, exact: true }).click()
  return page.getByRole('dialog', { name: '角色详情' })
}

async function screenshot(page: Page, info: TestInfo, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 })
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await mkdir(info.project.outputDir, { recursive: true })
  const path = join(info.project.outputDir, `role-status-${width}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(`role-status-${width}`, { path, contentType: 'image/png' })
}

async function setStatus(
  page: Page,
  org: string,
  role: Role,
  status: Role['status'],
  info?: TestInfo,
) {
  const disable = status === 'disabled'
  const label = disable ? '停用角色' : '启用角色'
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await drawer.getByRole('button', { name: label, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: label })
  if (info) {
    await screenshot(page, info, 1647)
    await screenshot(page, info, 320)
    await page.setViewportSize({ width: 1647, height: 900 })
  }
  const response = await businessWrite(
    page,
    'PUT',
    `/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}/status`,
    200,
    () =>
      dialog.getByRole('button', { name: disable ? '确认停用' : '确认启用', exact: true }).click(),
  )
  expect(await readJson<Role>(response)).toMatchObject({
    id: role.id,
    status,
    permissions: [permission],
  })
  const operation = await response.request().headerValue('idempotency-key')
  if (!operation) {
    throw new Error('角色状态操作缺少 ID')
  }
  const receipt = await page.request.get(`/api/v1/operations/${encodeURIComponent(operation)}`)
  requireStatus(receipt, 200)
  const audit = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/audit-events?operation_id=${encodeURIComponent(operation)}`,
  )
  requireStatus(audit, 200)
  const events = await readJson<{ items: { action: string; target_id: string }[] }>(audit)
  expect(events.items).toHaveLength(1)
  expect(events.items[0]).toMatchObject({
    action: disable ? 'role.disable' : 'role.enable',
    target_id: role.id,
  })
  await expect(
    drawer.getByRole('button', { name: disable ? '启用角色' : '停用角色', exact: true }),
  ).toBeVisible()
}

async function restoreBinding(
  page: Page,
  original: Awaited<ReturnType<typeof openBinding>>,
  roleId: string,
) {
  const response = await page.request.get(original.path)
  requireStatus(response, 200)
  const current = await readJson<Binding>(response)
  if (isDeepStrictEqual([...current.role_ids].sort(), [...original.binding.data.role_ids].sort())) {
    return
  }
  const expected = [...original.binding.data.role_ids, roleId].sort()
  if (current.has_protected_roles || !isDeepStrictEqual([...current.role_ids].sort(), expected)) {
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

async function restoreRole(page: Page, org: string, role: Role) {
  const response = await page.request.get(
    `/api/v1/organizations/${encodeURIComponent(org)}/roles/${encodeURIComponent(role.id)}`,
  )
  requireStatus(response, 200)
  const current = await readJson<Role>(response)
  if (current.status === 'disabled') {
    await openRole(page, role.name)
    await setStatus(page, org, role, 'active')
  }
}

test('real organization role status changes the existing member session', async ({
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
      await businessStep(admin, '核对成员初始权限', () => checkPermission(member, org, false))
      const role = await businessStep(admin, '创建测试角色', () =>
        createRole(admin, org, `测试启停 ${randomUUID()}`),
      )
      const progress = { disableConfirmed: false, enableAttempted: false }
      try {
        await businessStep(admin, '授予角色并核对权限', async () => {
          await replaceRoles(admin, original.path, original.binding.etag, [
            ...original.binding.data.role_ids,
            role.id,
          ])
          await checkPermission(member, org, true)
        })
        await businessStep(admin, '停用角色并核对撤权和审计', async () => {
          await openRole(admin, role.name)
          await setStatus(admin, org, role, 'disabled', info)
          progress.disableConfirmed = true
          await checkPermission(member, org, false)
        })
        await businessStep(admin, '启用角色并核对权限和审计', async () => {
          progress.enableAttempted = true
          await setStatus(admin, org, role, 'active')
          await checkPermission(member, org, true)
        })
      } finally {
        // 停用角色的绑定受到保护，恢复绑定前须先启用测试角色。
        try {
          if (progress.disableConfirmed && !progress.enableAttempted) {
            await restoreRole(admin, org, role)
          }
        } finally {
          await restoreBinding(admin, original, role.id)
        }
      }
      await businessStep(admin, '核对成员原会话权限已恢复', () =>
        checkPermission(member, org, false),
      )
    })
  })
})
