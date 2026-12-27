import { expect, type Page } from '@playwright/test'

import { failure } from './contract-server'
import { test } from './org-contract-cases'
import { adminRole, memberRole, orgPath, type OrgContractServer } from './org-contract-server'
import { orgLogin } from './org-contract-ui'

const roleId = memberRole.id
const rolePath = `${orgPath}/roles/${roleId}`
const membersPath = `${rolePath}/members`
const membersPage = `/organization/members?${new URLSearchParams({
  organization_id: 'org-first',
  role_id: roleId,
})}`
const member = {
  id: 'member-one',
  user_id: 'user-member',
  name: 'Example member',
  status: 'active',
}

// 使用当前模拟角色分配状态，让成员角色写入后的筛选结果同步变化。
function installRoleDetails(api: OrgContractServer) {
  for (const role of [memberRole, adminRole]) {
    api.override('GET', `${orgPath}/roles/${role.id}`, (request) => {
      const url = new URL(request.url())
      api.reads.push(`${url.pathname.replace('/api/v1', '')}${url.search}`)
      if (!api.signedIn || !api.permissions.includes('organization.roles.read')) {
        return failure(
          api.signedIn ? 403 : 401,
          api.signedIn ? 'permission_denied' : 'unauthenticated',
        )
      }
      return url.search ? failure(400, 'validation_failed') : { status: 200, json: role }
    })
    api.override('GET', `${orgPath}/roles/${role.id}/members`, (request) => {
      const url = new URL(request.url())
      api.reads.push(`${url.pathname.replace('/api/v1', '')}${url.search}`)
      const required = [
        'organization.roles.read',
        'organization.members.read',
        'organization.members.roles.read',
      ]
      if (!api.signedIn || !required.every((permission) => api.permissions.includes(permission))) {
        return failure(
          api.signedIn ? 403 : 401,
          api.signedIn ? 'permission_denied' : 'unauthenticated',
        )
      }
      const page = Number(url.searchParams.get('page') ?? 1)
      const size = Number(url.searchParams.get('page_size') ?? 20)
      const assigned =
        role.id === roleId ? api.roleIds.includes(roleId) : api.roleIds.includes(adminRole.id)
      const items = assigned ? [member] : []
      if (api.largeLists && role.id === roleId) {
        items.push(
          ...Array.from({ length: 20 }, (_, index) => ({
            id: `role-member-${index}`,
            user_id: `role-user-${index}`,
            name: `Role member ${index}`,
            status: 'active',
          })),
        )
      }
      return {
        status: 200,
        json: {
          items: items.slice((page - 1) * size, page * size),
          pagination: {
            page,
            page_size: size,
            total: items.length,
            total_pages: Math.ceil(items.length / size),
          },
        },
      }
    })
  }
}

async function openRole(page: Page) {
  await page.goto('/organization/roles')
  const trigger = page.getByRole('button', { name: '查看角色详情 普通成员', exact: true })
  await expect(trigger).toBeVisible()
  await trigger.press('Enter')
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect(drawer.getByText(roleId, { exact: true })).toBeVisible()
  return { trigger, drawer }
}

async function openRoleMembers(page: Page) {
  const { drawer } = await openRole(page)
  await drawer.getByRole('link', { name: '查看关联成员' }).click()
  await expect(page.getByText('关联角色：普通成员', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(
    new RegExp(`/organization/members\\?organization_id=org-first&role_id=${roleId}`),
  )
}

test('role detail is available with role read permission alone and restores keyboard focus', async ({
  page,
  orgApi,
}) => {
  installRoleDetails(orgApi)
  orgApi.permissions = ['organization.roles.read']
  await orgLogin(page)
  await page.goto('/organization/roles')
  const trigger = page.getByRole('button', { name: '查看角色详情 普通成员', exact: true })
  await expect(trigger).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${rolePath}`)).toHaveLength(0)
  await trigger.press('Enter')
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect(drawer.getByText(roleId, { exact: true })).toBeVisible()
  await expect(drawer.getByRole('link', { name: '查看关联成员' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(orgApi.writes).toHaveLength(0)
})

test('role members preserve pagination and refresh after role removal and restoration', async ({
  page,
  orgApi,
}) => {
  installRoleDetails(orgApi)
  orgApi.largeLists = true
  await orgLogin(page)
  await openRoleMembers(page)
  const filtered = page.getByText('关联角色：普通成员', { exact: true })
  await expect(filtered).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Example member' })).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByText('Role member 19', { exact: true })).toBeVisible()
  const refreshedPage = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === `/api/v1${membersPath}` && url.searchParams.get('page') === '2'
  })
  await page.getByRole('button', { name: '刷新数据' }).click()
  expect((await refreshedPage).status()).toBe(200)
  await expect(page.getByText('Role member 19', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '上一页' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Example member' })
  await expect(row).toBeVisible()
  orgApi.largeLists = false
  await row.getByRole('button', { name: '管理角色' }).click()
  await page.getByRole('checkbox', { name: '普通成员' }).uncheck()
  await page.getByRole('button', { name: '核对变更' }).click()
  const refreshed = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === `/api/v1${membersPath}`,
  )
  await page.getByRole('button', { name: '确认变更' }).click()
  const result = await refreshed
  expect(result.status()).toBe(200)
  expect((await result.json()).items).toEqual([])
  await expect(page.getByRole('status').filter({ hasText: '角色已更新' })).toBeVisible()
  await expect(page.getByText('暂无关联成员。', { exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)
  await expect(filtered).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  await page.getByRole('link', { name: '清除筛选' }).click()
  await expect(page).toHaveURL(/\/organization\/members$/)
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '管理角色' }).click()
  await page.getByRole('checkbox', { name: '普通成员' }).check()
  await page.getByRole('button', { name: '核对变更' }).click()
  await page.getByRole('button', { name: '确认变更' }).click()
  await expect(page.getByRole('status').filter({ hasText: '角色已更新' })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  await openRoleMembers(page)
  await expect(row).toBeVisible()
  expect(
    orgApi.reads.some((read) => read.startsWith(`${membersPath}?`) && read.includes('page=2')),
  ).toBe(true)
})

test('role details recover from missing records and clear data after permission revocation', async ({
  page,
  orgApi,
}) => {
  installRoleDetails(orgApi)
  await orgLogin(page)
  const { trigger, drawer } = await openRole(page)
  orgApi.override('GET', rolePath, () => failure(404, 'not_found'))
  await drawer.getByRole('button', { name: '刷新角色详情' }).click()
  await expect(drawer.getByRole('button', { name: '刷新角色列表' })).toBeVisible()
  await drawer.getByRole('button', { name: '刷新角色列表' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeVisible()
  installRoleDetails(orgApi)
  await trigger.click()
  await expect(drawer.getByText(roleId, { exact: true })).toBeVisible()
  orgApi.override('GET', rolePath, () => {
    orgApi.permissions = []
    return failure(403, 'permission_denied')
  })
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${rolePath}` && response.status() === 403,
  )
  const session = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/session',
  )
  await drawer.getByRole('button', { name: '刷新角色详情' }).click()
  await Promise.all([denied, session])
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText(roleId, { exact: true })).toHaveCount(0)
})

test('role member links require all permissions and reject invalid organization filters', async ({
  page,
  orgApi,
}) => {
  installRoleDetails(orgApi)
  orgApi.permissions = ['organization.roles.read', 'organization.members.read']
  await orgLogin(page)
  const { drawer } = await openRole(page)
  await expect(drawer.getByRole('link', { name: '查看关联成员' })).toHaveCount(0)
  const count = () => orgApi.calls.filter((call) => call.includes(`${membersPath}`)).length
  async function rejectFilter(path: string) {
    await page.goto(path)
    await expect(page.getByRole('link', { name: '清除筛选' })).toBeVisible()
    expect(count()).toBe(0)
    expect(orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/members`)).toHaveLength(0)
  }
  await rejectFilter(membersPage)
  await rejectFilter(membersPage.replace('org-first', 'org-second'))
  await rejectFilter(
    `/organization/members?organization_id=org-first&role_id=${roleId}&role_id=other`,
  )
  await rejectFilter('/organization/members?organization_id=org-first')
  await page.getByRole('link', { name: '清除筛选' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Example member' })).toBeVisible()
  expect(count()).toBe(0)
})

test('role members recover from missing roles and clear results when access is revoked', async ({
  page,
  orgApi,
}) => {
  installRoleDetails(orgApi)
  orgApi.override('GET', rolePath, () => failure(404, 'not_found'))
  await orgLogin(page)
  await page.goto(membersPage)
  await expect(page.getByRole('button', { name: '刷新角色详情' })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${membersPath}`)).toHaveLength(0)
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/members`)).toHaveLength(0)
  installRoleDetails(orgApi)
  await page.getByRole('button', { name: '刷新角色详情' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Example member' })
  await expect(row).toBeVisible()
  orgApi.override('GET', membersPath, () => {
    orgApi.permissions = orgApi.permissions.filter(
      (permission) => permission !== 'organization.members.roles.read',
    )
    return failure(403, 'permission_denied')
  })
  const denied = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${membersPath}` && response.status() === 403,
  )
  const session = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/session',
  )
  await page.getByRole('button', { name: '刷新数据' }).click()
  await Promise.all([denied, session])
  await expect(row).toHaveCount(0)
  await expect(page.getByText('访问权限已变化。请刷新会话后重新检查。')).toBeVisible()
  await page.getByRole('button', { name: '刷新会话' }).click()
  await expect(page.getByRole('link', { name: '清除筛选' })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === `GET /api/v1${orgPath}/members`)).toHaveLength(0)
})
