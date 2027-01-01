import { expect, type Page, type Request } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { adminRole, etag, memberRole, orgPath, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const roles = `${orgPath}/roles`
const catalog = `${orgPath}/role-permissions`
const roleId = 'keylo-console-org-role-00000000-0000-4000-8000-000000000001'
const permission = 'organization.parameters.read'
const custom = {
  id: roleId,
  name: '参数查看员',
  status: 'active',
  owner_organization_id: 'org-first',
  permissions: [permission],
  grantable: true,
  removable: true,
}

function installCatalog(api: OrgContractServer) {
  api.permissions.push('organization.roles.create', permission)
  api.override('GET', catalog, () => ({ status: 200, json: { permissions: [permission] } }))
}

async function openForm(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/roles')
  const button = page.getByRole('button', { name: '创建角色', exact: true })
  await expect(button).toBeVisible()
  await button.press('Enter')
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await expect(dialog).toBeVisible()
  return { button, dialog }
}

async function fillForm(page: Page, name = custom.name) {
  await page.getByLabel('角色名称', { exact: true }).fill(name)
  await page.getByRole('checkbox', { name: '查看参数', exact: true }).check()
}

async function submit(page: Page) {
  await page.getByRole('button', { name: '确认创建', exact: true }).click()
}

test('organization role creation uses the catalog and opens the new role detail', async ({
  page,
  orgApi,
}) => {
  installCatalog(orgApi)
  let created = false
  const writes: { key: string; body: unknown }[] = []
  orgApi.override('POST', roles, (request: Request) => {
    writes.push({ key: request.headers()['idempotency-key'] ?? '', body: request.postDataJSON() })
    created = true
    return { status: 201, json: custom }
  })
  orgApi.override('GET', roles, () => ({
    status: 200,
    json: {
      items: [adminRole, memberRole, ...(created ? [custom] : [])],
      pagination: { page: 1, page_size: 20, total: created ? 3 : 2, total_pages: 1 },
    },
  }))
  orgApi.override('GET', `${roles}/${roleId}`, () => ({ status: 200, json: custom }))
  const { button, dialog } = await openForm(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button).toBeFocused()
  await button.press('Enter')
  await expect(dialog.getByRole('checkbox', { name: '查看参数' })).toBeVisible()
  await submit(page)
  expect(writes).toHaveLength(0)
  await fillForm(page)
  await submit(page)
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await expect(detail.getByText('参数查看员', { exact: true })).toBeVisible()
  await expect(detail.getByText('本组织自定义', { exact: true })).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0].key).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
  expect(writes[0].body).toEqual({ name: custom.name, permissions: [permission] })
})

test('a newly created role exposes permission editing directly', async ({ page, orgApi }) => {
  installCatalog(orgApi)
  orgApi.permissions.push('organization.roles.write')
  let created = false
  let current = custom
  const writes: { match: string | undefined; body: unknown }[] = []
  orgApi.override('POST', roles, () => {
    created = true
    return { status: 201, json: custom }
  })
  orgApi.override('GET', roles, () => ({
    status: 200,
    json: {
      items: created ? [current] : [],
      pagination: { page: 1, page_size: 20, total: created ? 1 : 0, total_pages: 1 },
    },
  }))
  orgApi.override('GET', `${roles}/${roleId}`, () => ({ status: 200, json: current }))
  orgApi.override('GET', `${roles}/${roleId}/edit-context`, () => ({
    status: 200,
    json: {
      role: current,
      delegable_permissions: ['organization.dictionaries.read', permission],
      direct_member_count: 2,
    },
    headers: { ETag: etag },
  }))
  orgApi.override('PUT', `${roles}/${roleId}`, (request) => {
    writes.push({ match: request.headers()['if-match'], body: request.postDataJSON() })
    current = { ...custom, permissions: ['organization.dictionaries.read', permission] }
    return { status: 200, json: current, headers: { ETag: etag } }
  })
  const { dialog } = await openForm(page)
  await fillForm(page)
  await submit(page)
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await expect(detail).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: custom.name })
  const edit = row.getByRole('button', { name: '编辑权限', exact: true })
  await expect(edit).toBeVisible()
  await edit.click()
  const editor = page.getByRole('dialog', { name: '编辑角色' })
  await expect(editor.getByRole('checkbox', { name: '查看参数' })).toBeChecked()
  await editor.getByRole('checkbox', { name: '查看字典' }).check()
  await editor.getByRole('button', { name: '核对变更' }).click()
  await expect(editor.getByText('直接关联成员', { exact: true })).toBeVisible()
  await editor.getByRole('button', { name: '确认保存' }).click()
  await expect.poll(() => writes.length).toBe(1)
  await expect(editor).toHaveCount(0)
  expect(writes[0]).toEqual({
    match: etag,
    body: { name: custom.name, permissions: ['organization.dictionaries.read', permission] },
  })
})

test('organization role name conflict preserves the draft for an explicit retry', async ({
  page,
  orgApi,
}) => {
  installCatalog(orgApi)
  const keys: string[] = []
  orgApi.override('POST', roles, (request) => {
    keys.push(request.headers()['idempotency-key'] ?? '')
    return failure(409, 'role_name_conflict')
  })
  await openForm(page)
  await fillForm(page, '重复角色')
  await submit(page)
  await expect(page.getByText('本组织已存在同名角色，请使用其他名称。')).toBeVisible()
  await expect(page.getByLabel('角色名称', { exact: true })).toHaveValue('重复角色')
  await expect(page.getByRole('checkbox', { name: '查看参数' })).toBeChecked()
  expect(keys).toHaveLength(1)
  await page.getByLabel('角色名称', { exact: true }).fill('新角色')
  await submit(page)
  await expect.poll(() => keys.length).toBe(2)
  expect(keys[0]).not.toBe(keys[1])
})

test('organization role creation requires current permission', async ({ page, orgApi }) => {
  await orgLogin(page)
  await page.goto('/organization/roles')
  await expect(page.getByRole('heading', { name: '角色与权限' })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建角色' })).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call.includes('/role-permissions'))).toHaveLength(0)
  expect(orgApi.calls.filter((call) => call === `POST /api/v1${roles}`)).toHaveLength(0)
})

test('uncertain organization role creation checks the original receipt without another POST', async ({
  page,
  orgApi,
}) => {
  installCatalog(orgApi)
  const keys: string[] = []
  const reads: string[] = []
  orgApi.override('POST', roles, (request) => {
    const key = request.headers()['idempotency-key'] ?? ''
    keys.push(key)
    orgApi.override('GET', `/operations/${key}`, () => {
      reads.push(key)
      return failure(404, 'not_found')
    })
    return failure(503, 'unavailable')
  })
  await openForm(page)
  await fillForm(page)
  await submit(page)
  await expect.poll(() => reads.length).toBeGreaterThan(0)
  await expect(page.getByRole('alert').first()).toBeVisible()
  expect(keys).toHaveLength(1)
  expect(reads.every((key) => key === keys[0])).toBe(true)
  await page.getByRole('button', { name: '查询结果', exact: true }).click()
  await expect.poll(() => reads.length).toBeGreaterThan(1)
  expect(keys).toHaveLength(1)
})

test('manual receipt recovery opens the created organization role without another POST', async ({
  page,
  orgApi,
}) => {
  installCatalog(orgApi)
  const keys: string[] = []
  const reads: string[] = []
  orgApi.override('POST', roles, (request) => {
    const key = request.headers()['idempotency-key'] ?? ''
    keys.push(key)
    orgApi.override('GET', `/operations/${key}`, () => {
      reads.push(key)
      if (reads.length === 1) {
        return failure(404, 'not_found')
      }
      return {
        status: 200,
        json: {
          operation_id: key,
          status: 'completed',
          resource_id: roleId,
          audit_event_id: 'audit-role-created',
        },
      }
    })
    return failure(503, 'unavailable')
  })
  orgApi.override('GET', `${roles}/${roleId}`, () => ({ status: 200, json: custom }))
  await openForm(page)
  await fillForm(page)
  await submit(page)
  await expect.poll(() => reads.length).toBe(1)
  await expect(
    page.getByRole('alert').filter({ hasText: '无法确认操作结果。请先查询原操作结果。' }),
  ).toBeVisible()
  await page.getByRole('button', { name: '查询结果', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '角色详情' })
  await expect(detail.getByText(custom.name, { exact: true })).toBeVisible()
  await expect(detail.getByText('本组织自定义', { exact: true })).toBeVisible()
  expect(keys).toHaveLength(1)
  expect(reads).toEqual([keys[0], keys[0]])
})
