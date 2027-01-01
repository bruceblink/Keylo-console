import { expect, type Page, type Request } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, orgPath, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const roleId = 'keylo-console-org-role-00000000-0000-4000-8000-000000000001'
const roles = `${orgPath}/roles`
const rolePath = `${roles}/${roleId}`
const contextPath = `${rolePath}/edit-context`
const permissions = [
  'organization.roles.read',
  'organization.roles.write',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
]
const initial = {
  id: roleId,
  name: '参数查看员',
  status: 'active',
  owner_organization_id: 'org-first',
  permissions: ['organization.parameters.read'],
  grantable: true,
  removable: true,
}
const catalog = ['organization.dictionaries.read', 'organization.parameters.read']

function installRole(api: OrgContractServer) {
  api.permissions = [...permissions]
  const state = { role: { ...initial }, version: etag, count: 2 }
  api.override('GET', roles, () => ({
    status: 200,
    json: {
      items: [state.role],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
    },
  }))
  api.override('GET', rolePath, () => ({ status: 200, json: state.role }))
  api.override('GET', contextPath, () => ({
    status: 200,
    json: { role: state.role, delegable_permissions: catalog, direct_member_count: state.count },
    headers: { ETag: state.version },
  }))
  return state
}

async function openDetail(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '查看角色详情 参数查看员', exact: true }).press('Enter')
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await expect(detail.getByText(roleId, { exact: true })).toBeVisible()
  return detail
}

async function openEdit(page: Page) {
  const detail = await openDetail(page)
  await detail.getByRole('button', { name: '编辑角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await expect(dialog.getByLabel('角色名称', { exact: true })).toHaveValue(initial.name)
  return dialog
}

async function review(page: Page) {
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await dialog.getByLabel('角色名称', { exact: true }).fill('字典查看员')
  await dialog.getByRole('checkbox', { name: '查看参数', exact: true }).uncheck()
  await dialog.getByRole('checkbox', { name: '查看字典', exact: true }).check()
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  await expect(dialog.getByText('增加的权限', { exact: true })).toBeVisible()
  await expect(dialog.getByText('移除的权限', { exact: true })).toBeVisible()
  await expect(dialog.getByText('直接关联成员', { exact: true })).toBeVisible()
  return dialog
}

function record(request: Request) {
  const headers = request.headers()
  return {
    key: headers['idempotency-key'],
    match: headers['if-match'],
    body: request.postDataJSON() as unknown,
  }
}

test('role permission menu opens editing directly and returns keyboard focus', async ({
  page,
  orgApi,
}) => {
  const state = installRole(orgApi)
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', rolePath, (request) => {
    writes.push(record(request))
    state.role = { ...state.role, name: '字典查看员', permissions: [catalog[0]] }
    state.version = nextEtag
    return { status: 200, json: state.role, headers: { ETag: state.version } }
  })
  await orgLogin(page)
  await page.goto('/organization/roles')
  const menu = page.getByRole('button', { name: '权限管理 参数查看员', exact: true })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: '查看权限' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: '查看权限' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: '编辑权限' })).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await expect(dialog.getByLabel('角色名称', { exact: true })).toHaveValue(initial.name)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(menu).toBeFocused()
  await menu.click()
  await page.getByRole('menuitem', { name: '编辑权限' }).click()
  await review(page)
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: '权限管理 字典查看员' })).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0].body).toEqual({ name: '字典查看员', permissions: [catalog[0]] })
})

test('role permission menu prevents editing shared, disabled and unauthorized roles', async ({
  page,
  orgApi,
}) => {
  installRole(orgApi)
  const shared = {
    ...initial,
    id: 'shared-role',
    name: '共享角色',
    owner_organization_id: undefined,
  }
  const disabled = {
    ...initial,
    id: 'disabled-role',
    name: '停用角色',
    status: 'disabled',
    grantable: false,
    removable: false,
    restriction_reason: 'role_disabled',
  }
  orgApi.override('GET', roles, () => ({
    status: 200,
    json: {
      items: [initial, shared, disabled],
      pagination: { page: 1, page_size: 20, total: 3, total_pages: 1 },
    },
  }))
  await orgLogin(page)
  await page.goto('/organization/roles')
  async function checkReadOnlyMenu(name: string) {
    await page.getByRole('button', { name: `权限管理 ${name}`, exact: true }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toHaveCount(1)
    await expect(menu.getByRole('menuitem', { name: '查看权限' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: '编辑权限' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
  }
  await checkReadOnlyMenu('共享角色')
  await checkReadOnlyMenu('停用角色')
  orgApi.permissions = permissions.filter((p) => p !== 'organization.members.roles.write')
  await page.reload()
  await page.getByRole('button', { name: '权限管理 参数查看员', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: '编辑权限' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: '查看权限' }).click()
  await expect(page.getByRole('dialog', { name: '角色详情' })).toBeVisible()
})

test('organization role editing reviews changes, cancels and opens the updated detail', async ({
  page,
  orgApi,
}) => {
  const state = installRole(orgApi)
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', rolePath, (request) => {
    writes.push(record(request))
    state.role = { ...state.role, name: '字典查看员', permissions: [catalog[0]] }
    state.version = nextEtag
    return { status: 200, json: state.role, headers: { ETag: state.version } }
  })
  const dialog = await openEdit(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '编辑角色', exact: true }).click()
  await review(page)
  await expect(dialog.getByText('查看字典', { exact: true })).toBeVisible()
  await expect(dialog.getByText('查看参数', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '返回修改', exact: true }).click()
  await expect(dialog.getByLabel('角色名称', { exact: true })).toHaveValue('字典查看员')
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  expect(writes).toHaveLength(0)
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '角色详情' }).getByText('字典查看员')).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0]).toEqual({
    key: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/),
    match: etag,
    body: { name: '字典查看员', permissions: [catalog[0]] },
  })
})

test('organization role editing reloads the context after a version conflict', async ({
  page,
  orgApi,
}) => {
  const state = installRole(orgApi)
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', rolePath, (request) => {
    writes.push(record(request))
    state.version = nextEtag
    state.count = 3
    return failure(412, 'version_conflict')
  })
  const dialog = await openEdit(page)
  await review(page)
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(page.getByText('角色或关联成员已变化，请核对最新版本。')).toBeVisible()
  expect(writes).toHaveLength(1)
  await page.getByRole('button', { name: '重新核对', exact: true }).click()
  await expect(dialog.getByText('直接关联成员', { exact: true })).toBeVisible()
  expect(
    orgApi.calls.filter((call) => call === `GET /api/v1${contextPath}`).length,
  ).toBeGreaterThan(1)
  expect(writes).toHaveLength(1)
  orgApi.override('PUT', rolePath, (request) => {
    writes.push(record(request))
    state.role = { ...state.role, name: '字典查看员', permissions: [catalog[0]] }
    return { status: 200, json: state.role, headers: { ETag: `"${'c'.repeat(64)}"` } }
  })
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '角色详情' }).getByText('字典查看员')).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[1].match).toBe(nextEtag)
  expect(writes[1].key).not.toBe(writes[0].key)
})

test('organization role editing requires every permission and handles a denied context', async ({
  page,
  orgApi,
}) => {
  installRole(orgApi)
  orgApi.permissions = permissions.filter(
    (permission) => permission !== 'organization.members.roles.write',
  )
  const detail = await openDetail(page)
  await expect(detail.getByRole('button', { name: '编辑角色', exact: true })).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${contextPath}`)).toHaveLength(0)
  await page.keyboard.press('Escape')
  orgApi.permissions = [...permissions]
  await page.reload()
  await page.getByRole('button', { name: '查看角色详情 参数查看员', exact: true }).click()
  orgApi.override('GET', contextPath, () => failure(403, 'permission_denied'))
  await page.getByRole('button', { name: '编辑角色', exact: true }).click()
  await expect
    .poll(() => orgApi.calls.filter((call) => call === `GET /api/v1${contextPath}`).length)
    .toBe(1)
  expect(orgApi.calls.filter((call) => call === `PUT /api/v1${rolePath}`)).toHaveLength(0)
})

test('organization role editing keeps name entry open after a name conflict', async ({
  page,
  orgApi,
}) => {
  const state = installRole(orgApi)
  const writes: ReturnType<typeof record>[] = []
  orgApi.override('PUT', rolePath, (request) => {
    writes.push(record(request))
    if (writes.length === 1) {
      return failure(409, 'role_name_conflict')
    }
    state.role = { ...state.role, name: '新角色', permissions: [catalog[0]] }
    return { status: 200, json: state.role, headers: { ETag: nextEtag } }
  })
  await openEdit(page)
  const dialog = await review(page)
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(dialog.getByText('本组织已存在同名角色，请使用其他名称。')).toBeVisible()
  const name = dialog.getByLabel('角色名称', { exact: true })
  await name.selectText()
  await name.pressSequentially('新')
  await expect(name).toHaveValue('新')
  await expect(dialog.getByText('核对角色变更', { exact: true })).toHaveCount(0)
  await name.pressSequentially('角色')
  await expect(name).toHaveValue('新角色')
  expect(writes).toHaveLength(1)
  await dialog.getByRole('button', { name: '核对变更', exact: true }).click()
  await expect(dialog.getByText('核对角色变更', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect(
    page.getByRole('dialog', { name: '角色详情' }).getByText('新角色', { exact: true }),
  ).toBeVisible()
  expect(writes).toHaveLength(2)
  expect(writes[1].key).not.toBe(writes[0].key)
  expect(writes[1].body).toEqual({ name: '新角色', permissions: [catalog[0]] })
})

test('uncertain organization role editing queries the original operation without another PUT', async ({
  page,
  orgApi,
}) => {
  installRole(orgApi)
  const writes: ReturnType<typeof record>[] = []
  const receipts: string[] = []
  orgApi.override('PUT', rolePath, (request) => {
    const write = record(request)
    writes.push(write)
    const key = write.key
    orgApi.override('GET', `/operations/${key}`, () => {
      receipts.push(key)
      return failure(404, 'not_found')
    })
    return failure(503, 'unavailable')
  })
  await openEdit(page)
  const dialog = await review(page)
  await dialog.getByRole('button', { name: '确认保存', exact: true }).click()
  await expect.poll(() => receipts.length).toBeGreaterThan(0)
  await expect(
    page.getByRole('alert').filter({ hasText: '无法确认操作结果' }).first(),
  ).toBeVisible()
  await page.getByRole('button', { name: '查询结果', exact: true }).click()
  await expect.poll(() => receipts.length).toBeGreaterThan(1)
  expect(writes).toHaveLength(1)
  expect(receipts.every((key) => key === writes[0].key)).toBe(true)
})
