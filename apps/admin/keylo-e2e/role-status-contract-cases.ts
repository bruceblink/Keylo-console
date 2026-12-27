import { expect, type Page, type Request } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { etag, nextEtag, orgPath, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const roles = `${orgPath}/roles`
const id = 'keylo-console-org-role-00000000-0000-4000-8000-000000000001'
const path = `${roles}/${id}`
const permissions = [
  'organization.roles.read',
  'organization.roles.write',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
]
type Role = {
  id: string
  name: string
  status: 'active' | 'disabled'
  owner_organization_id?: string
  permissions: string[]
  grantable: boolean
  removable: boolean
  restriction_reason?: string
}

function install(api: OrgContractServer) {
  api.permissions = [...permissions]
  const state: { role: Role; version: string; count: number } = {
    role: {
      id,
      name: '参数查看员',
      status: 'active',
      owner_organization_id: 'org-first',
      permissions: ['organization.parameters.read'],
      grantable: true,
      removable: true,
    },
    version: etag,
    count: 2,
  }
  api.override('GET', roles, () => ({
    status: 200,
    json: {
      items: [state.role],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
    },
  }))
  api.override('GET', path, () => ({ status: 200, json: state.role }))
  api.override('GET', `${path}/edit-context`, () => ({
    status: 200,
    json: {
      role: state.role,
      delegable_permissions: state.role.permissions,
      direct_member_count: state.count,
    },
    headers: { ETag: state.version },
  }))
  return state
}

async function detail(page: Page) {
  await orgLogin(page)
  await page.goto('/organization/roles')
  await page.getByRole('button', { name: '查看角色详情 参数查看员', exact: true }).click()
  return page.getByRole('dialog', { name: '角色详情' })
}

function write(request: Request) {
  return {
    key: request.headers()['idempotency-key'],
    match: request.headers()['if-match'],
    body: request.postDataJSON() as unknown,
  }
}

test('organization role status cancels, disables and enables with fresh versions', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const writes: ReturnType<typeof write>[] = []
  orgApi.override('PUT', `${path}/status`, (request) => {
    const entry = write(request)
    writes.push(entry)
    state.role =
      (entry.body as { status: Role['status'] }).status === 'disabled'
        ? {
            ...state.role,
            status: 'disabled',
            grantable: false,
            removable: false,
            restriction_reason: 'role_disabled',
          }
        : {
            ...state.role,
            status: 'active',
            grantable: true,
            removable: true,
            restriction_reason: undefined,
          }
    state.version = writes.length === 1 ? nextEtag : `"${'c'.repeat(64)}"`
    return { status: 200, json: state.role, headers: { ETag: state.version } }
  })
  const drawer = await detail(page)
  await drawer.getByRole('button', { name: '停用角色', exact: true }).click()
  let dialog = page.getByRole('dialog', { name: '停用角色' })
  await expect(dialog.getByText('直接关联成员', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(writes).toHaveLength(0)
  await drawer.getByRole('button', { name: '停用角色', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '启用角色', exact: true })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '编辑角色', exact: true })).toHaveCount(0)
  await drawer.getByRole('button', { name: '启用角色', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '启用角色' })
  await dialog.getByRole('button', { name: '确认启用', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '停用角色', exact: true })).toBeVisible()
  expect(writes).toEqual([
    {
      key: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/),
      match: etag,
      body: { status: 'disabled' },
    },
    {
      key: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/),
      match: nextEtag,
      body: { status: 'active' },
    },
  ])
  expect(writes[0].key).not.toBe(writes[1].key)
})

test('organization role status requires all permissions and hides protected actions', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  orgApi.permissions = permissions.filter((p) => p !== 'organization.members.roles.write')
  let drawer = await detail(page)
  await expect(drawer.getByRole('button', { name: '停用角色' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  orgApi.permissions = [...permissions]
  state.role = {
    ...state.role,
    owner_organization_id: undefined,
    grantable: false,
    removable: false,
    restriction_reason: 'role_not_managed',
  }
  await page.reload()
  await page.getByRole('button', { name: '查看角色详情 参数查看员', exact: true }).click()
  drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect(drawer.getByRole('button', { name: '停用角色' })).toHaveCount(0)
  await expect(drawer.getByRole('button', { name: '启用角色' })).toHaveCount(0)
  expect(orgApi.calls.filter((call) => call === `PUT /api/v1${path}/status`)).toHaveLength(0)
})

test('organization role status requires a fresh review after a version conflict', async ({
  page,
  orgApi,
}) => {
  const state = install(orgApi)
  const writes: ReturnType<typeof write>[] = []
  orgApi.override('PUT', `${path}/status`, (request) => {
    writes.push(write(request))
    state.version = nextEtag
    state.count = 3
    return failure(412, 'version_conflict')
  })
  const drawer = await detail(page)
  await drawer.getByRole('button', { name: '停用角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click()
  await dialog.getByRole('button', { name: '重新核对', exact: true }).click()
  await expect(dialog.getByText('3', { exact: true })).toBeVisible()
  expect(writes).toHaveLength(1)
  orgApi.override('PUT', `${path}/status`, (request) => {
    writes.push(write(request))
    state.role = {
      ...state.role,
      status: 'disabled',
      grantable: false,
      removable: false,
      restriction_reason: 'role_disabled',
    }
    return { status: 200, json: state.role, headers: { ETag: `"${'c'.repeat(64)}"` } }
  })
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click()
  await expect(drawer.getByRole('button', { name: '启用角色' })).toBeVisible()
  expect(writes[1].match).toBe(nextEtag)
  expect(writes[1].key).not.toBe(writes[0].key)
})

test('uncertain organization role status checks the receipt without a second write', async ({
  page,
  orgApi,
}) => {
  install(orgApi)
  const writes: ReturnType<typeof write>[] = []
  const receipts: string[] = []
  orgApi.override('PUT', `${path}/status`, (request) => {
    const entry = write(request)
    writes.push(entry)
    orgApi.override('GET', `/operations/${entry.key}`, () => {
      receipts.push(entry.key)
      return failure(404, 'not_found')
    })
    return failure(503, 'unavailable')
  })
  const drawer = await detail(page)
  await drawer.getByRole('button', { name: '停用角色', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用', exact: true }).click()
  await expect.poll(() => receipts.length).toBeGreaterThan(0)
  await dialog.getByRole('button', { name: '查询结果', exact: true }).click()
  await expect.poll(() => receipts.length).toBeGreaterThan(1)
  expect(writes).toHaveLength(1)
  expect(receipts.every((key) => key === writes[0].key)).toBe(true)
})
