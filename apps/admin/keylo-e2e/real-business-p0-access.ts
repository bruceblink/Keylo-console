import { expect, type Browser, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  selectBusinessOrganization,
  uniqueCode,
  withBusinessPage,
} from './real-business-browser'
import { openBinding, replaceRoles } from './real-dashboard-permission-revocation'
import { required, requireStatus } from './real-org-browser'

type Session = { active_organization_id: string }
type Binding = { role_ids: string[]; has_protected_roles: boolean }

async function createRole(page: Page, organization: string, labels: string[]) {
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '创建角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await dialog.getByLabel('角色名称', { exact: true }).fill(uniqueCode())
  // 对同一表单的复选框逐项操作，避免并行触发相邻 React 状态更新。
  await labels.reduce<Promise<void>>(async (previous, label) => {
    await previous
    await dialog.getByRole('checkbox', { name: label, exact: true }).check()
  }, Promise.resolve())
  const response = await businessWrite(
    page,
    'POST',
    `/organizations/${organization}/roles`,
    201,
    () => dialog.getByRole('button', { name: '确认创建', exact: true }).click(),
  )
  return (await readJson<{ id: string }>(response)).id
}

// 用真实管理员会话改变合成成员的角色；读回版本后只替换本测试的角色。
async function setRole(
  page: Page,
  path: string,
  original: string[],
  role: string,
  enabled: boolean,
) {
  const current = await page.request.get(path)
  requireStatus(current, 200)
  const binding = await readJson<Binding>(current)
  expect(binding.has_protected_roles).toBe(false)
  expect([...binding.role_ids].filter((id) => id !== role).sort()).toEqual([...original].sort())
  const target = enabled ? [...original, role] : original
  if ([...binding.role_ids].sort().join(',') === [...target].sort().join(',')) {
    return
  }
  const etag = current.headers().etag
  if (!etag) {
    throw new Error('成员角色缺少版本')
  }
  await replaceRoles(page, path, etag, target)
}

export async function withScopedMember(
  browser: Browser,
  baseURL: string | undefined,
  labels: string[],
  action: (
    member: Page,
    organization: string,
    setAccess: (enabled: boolean) => Promise<void>,
    admin: Page,
  ) => Promise<void>,
) {
  await withBusinessPage(browser, baseURL, async (admin) => {
    await businessLogin(admin, 'admin')
    const organizationName = required('KEYLO_E2E_ORGANIZATION')
    await selectBusinessOrganization(admin, organizationName)
    const current = await admin.request.get('/api/v1/session')
    requireStatus(current, 200)
    const { active_organization_id: organization } = await readJson<Session>(current)
    const original = await openBinding(admin, required('KEYLO_E2E_MEMBER_USERNAME'))
    expect(original.binding.data.has_protected_roles).toBe(false)
    const role = await businessStep(admin, '创建专项可委派角色', () =>
      createRole(admin, organization, labels),
    )
    const setAccess = (enabled: boolean) =>
      setRole(admin, original.path, original.binding.data.role_ids, role, enabled)
    try {
      await withBusinessPage(browser, baseURL, async (member) => {
        await businessLogin(member, 'member')
        await selectBusinessOrganization(member, organizationName)
        await action(member, organization, setAccess, admin)
      })
    } finally {
      await setAccess(false)
    }
  })
}
