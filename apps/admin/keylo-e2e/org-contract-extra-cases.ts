import { expect } from '@playwright/test'

import { test } from './org-contract-cases'
import { adminRole, memberRole, orgPath } from './org-contract-server'
import {
  confirmGrant,
  inviteMember,
  openMemberRoles,
  orgLogin,
  prepareGrant,
} from './org-contract-ui'
import { isOrganizationPath } from './organization-response'
import { signOut } from './real-org-browser'

test('sign out from a forbidden organization page uses sidebar navigation', async ({
  page,
  orgApi,
}) => {
  orgApi.permissions = []
  await orgLogin(page)
  await page.goto('/organization/members')
  await expect(page.getByText(/没有权限|无权|权限不足/).first()).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('link', { name: '个人账户', exact: true }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('navigation', { name: '管理导航' })
      .getByRole('link', { name: '个人账户', exact: true }),
  ).toBeVisible()
  await signOut(page)
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  expect(orgApi.calls.filter((call) => call === 'DELETE /api/v1/session')).toHaveLength(1)
})

test('organization response matching excludes HTML pages and nested resources', () => {
  expect(isOrganizationPath('/organization/members', 'members')).toBe(false)
  expect(isOrganizationPath('/organization/roles', 'roles')).toBe(false)
  expect(isOrganizationPath('/audit', 'audit-events')).toBe(false)
  expect(isOrganizationPath('/api/v1/organizations/org-first/members', 'members')).toBe(true)
  expect(isOrganizationPath('/api/v1/organizations/org-first/roles', 'roles')).toBe(true)
  expect(isOrganizationPath('/api/v1/organizations/org-first/audit-events', 'audit-events')).toBe(
    true,
  )
  expect(isOrganizationPath('/api/v1/organizations//members', 'members')).toBe(false)
  expect(
    isOrganizationPath('/api/v1/organizations/org-first/members/member-one/roles', 'roles'),
  ).toBe(false)
})

test('protected assignments are preserved without sending hidden roles', async ({
  page,
  orgApi,
}) => {
  await orgLogin(page)
  await openMemberRoles(page, 'Protected member')
  await expect(page.getByText(/受保护角色/).first()).toBeVisible()
  await page.getByRole('checkbox', { name: '组织管理员' }).check()
  await page.getByRole('button', { name: '核对变更' }).click()
  await confirmGrant(page)
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  expect(orgApi.writes[0].body).toEqual({ role_ids: [memberRole.id, adminRole.id] })
  expect(orgApi.protectedMemberRoleIds).toEqual([memberRole.id, adminRole.id])
})

test('cancelled verification keeps the role draft without resubmitting', async ({
  page,
  orgApi,
}) => {
  orgApi.stepUp = true
  await orgLogin(page)
  await prepareGrant(page)
  await confirmGrant(page)
  await expect(page.getByRole('heading', { name: '确认敏感操作' })).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
  await expect(page.getByRole('checkbox', { name: '组织管理员' })).toBeChecked()
  expect(orgApi.writes).toHaveLength(1)
})

for (const status of [401, 403] as const) {
  test(`organization read ${status} removes stale access`, async ({ page, orgApi }) => {
    await orgLogin(page)
    await page.goto('/organization/members')
    await expect(page.getByText('Example member', { exact: true })).toBeVisible()
    orgApi.readFailure = {
      path: `${orgPath}/members`,
      status,
      code: status === 401 ? 'unauthenticated' : 'permission_denied',
    }
    await page.getByRole('button', { name: '刷新数据' }).click()
    if (status === 401) {
      await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
    } else {
      await expect(page.getByText(/没有权限|无权|权限不足/).first()).toBeVisible()
    }
    await expect(page.getByText('Example member', { exact: true })).toHaveCount(0)
    expect(orgApi.writes).toHaveLength(0)
  })
}

for (const width of [320, 390]) {
  test(`organization directories expose actions without horizontal scrolling at ${width}px`, async ({
    page,
    orgApi,
  }) => {
    await page.setViewportSize({ width, height: 760 })
    await orgLogin(page)
    await page.goto('/organization/roles')
    const roles = page.getByRole('region', { name: '角色与权限' })
    await expect(roles.getByRole('button', { name: /权限管理/ }).first()).toBeVisible()
    await expect
      .poll(() => roles.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(1)
    const roleMenu = roles.getByRole('button', { name: /权限管理/ }).first()
    await expect(roleMenu).toBeInViewport()
    await roleMenu.click()
    await expect(page.getByRole('menuitem', { name: '查看权限' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.goto('/organization/members')
    const members = page.getByRole('region', { name: '组织成员' })
    const row = members.getByRole('row').filter({ hasText: 'Example member' })
    await expect(row.getByRole('button', { name: '管理角色' })).toBeVisible()
    await expect
      .poll(() => members.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(1)
    await expect(row.getByRole('button', { name: '查看成员详情 Example member' })).toBeInViewport()
    await expect(page.getByRole('button', { name: '邀请成员' })).toBeVisible()
    await expect(page.getByRole('button', { name: '我发出的邀请' })).toBeVisible()
    await row.getByRole('button', { name: '管理角色' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(orgApi.reads.some((path) => path.includes('/roles?'))).toBe(true)
    expect(orgApi.reads.some((path) => path.includes('/members?'))).toBe(true)
  })
}

test('role and member lists and audit use server pagination and filters', async ({
  page,
  orgApi,
}) => {
  orgApi.largeLists = true
  await orgLogin(page)
  await page.goto('/organization/roles')
  await expect(page.getByText('组织管理员', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  const restricted = page.getByRole('cell', {
    name: '查看角色详情 Extra role 18 共享角色 此角色不可变更。',
    exact: true,
  })
  await expect(restricted).toBeVisible()
  await expect(restricted).toContainText('Extra role 18')
  await expect(restricted).toContainText('此角色不可变更。')
  await expect(restricted.getByText('共享角色', { exact: true })).toBeVisible()
  await expect(
    restricted.getByRole('button', { name: '查看角色详情 Extra role 18', exact: true }),
  ).toBeVisible()
  const row = page.getByRole('row').filter({ has: restricted })
  const actions = row.getByRole('cell').last()
  await expect(actions.getByText('共享角色不属于当前组织，仅可查看。')).toBeVisible()
  await expect(actions.getByRole('button', { name: '编辑权限', exact: true })).toHaveCount(0)
  await actions.getByRole('button', { name: '权限管理 Extra role 18', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: '查看权限', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect
    .poll(() => orgApi.reads.some((path) => path.includes('/roles?') && path.includes('page=2')))
    .toBe(true)
  await page.goto('/organization/members')
  await expect(page.getByText('Example member', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByText('Extra member 18', { exact: true })).toBeVisible()
  await page.goto('/audit')
  await expect(page.getByRole('button', { name: '下一页' })).toBeEnabled()
  await page.getByRole('button', { name: '下一页' }).click()
  await expect
    .poll(() =>
      orgApi.reads.some((path) => path.includes('/audit-events?') && path.includes('page=2')),
    )
    .toBe(true)
  await page.getByLabel('操作 ID').fill('operation-extra-0019')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect
    .poll(() =>
      orgApi.reads.some(
        (path) => path.includes('operation_id=operation-extra-0019') && path.includes('page=1'),
      ),
    )
    .toBe(true)
  await expect(page.getByRole('button', { name: '查看详情' })).toHaveCount(1)
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page.getByLabel('操作 ID')).toHaveValue('')
})

test('role list rate limit waits before retrying', async ({ page, orgApi }) => {
  orgApi.readFailure = { path: `${orgPath}/roles`, status: 429, code: 'rate_limited' }
  await orgLogin(page)
  await page.goto('/organization/roles')
  await expect(page.getByRole('alert').first()).toBeVisible()
  const retry = page.getByRole('button', { name: '重试' })
  await expect(retry).toBeDisabled()
  orgApi.readFailure = undefined
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(page.getByText('组织管理员', { exact: true }).first()).toBeVisible()
})

test('audit action and result filters reset pagination and persist on retry', async ({
  page,
  orgApi,
}) => {
  orgApi.largeLists = true
  await orgLogin(page)
  await page.goto('/audit')
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(() => orgApi.reads.at(-1)).toContain('page=2')

  const action = page.getByRole('textbox', { name: '动作代码' })
  await action.fill('member.*')
  const submit = page.getByRole('button', { name: '查询', exact: true })
  await submit.click()
  await expect(action).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => orgApi.reads.at(-1)).toContain('page=2')

  await action.fill('member.roles.replace')
  const result = page.getByRole('combobox', { name: '结果', exact: true })
  await result.selectOption('failed')
  await submit.click()
  const query = /page=1.*action=member\.roles\.replace&result=failed/
  await expect.poll(() => orgApi.reads.at(-1)).toMatch(query)
  await expect(page.getByText('没有符合条件的审计记录。')).toBeVisible()
  await expect(page.getByRole('button', { name: '查看详情' })).toHaveCount(0)

  orgApi.readFailure = { path: `${orgPath}/audit-events`, status: 503, code: 'unavailable' }
  await submit.click()
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 })
  orgApi.readFailure = undefined
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect.poll(() => orgApi.reads.at(-1)).toMatch(query)
  await expect(page.getByText('没有符合条件的审计记录。')).toBeVisible()

  await result.selectOption('success')
  await submit.click()
  await expect(page.getByRole('button', { name: '查看详情' }).first()).toBeVisible()
  orgApi.permissions = orgApi.permissions.filter(
    (permission) => permission !== 'organization.audit.read',
  )
  await submit.click()
  await expect(page.getByRole('button', { name: '刷新会话' })).toBeVisible()
  await expect(page.getByRole('button', { name: '查看详情' })).toHaveCount(0)
})

test('receipt rate limit waits and retries only the original operation', async ({
  page,
  orgApi,
}) => {
  orgApi.writeStatus = 503
  orgApi.receiptLimited = true
  await orgLogin(page)
  await prepareGrant(page)
  await confirmGrant(page)
  await expect(page.getByRole('button', { name: '查询结果' })).toBeVisible()
  const id = orgApi.writes[0].key
  await expect(page.getByText(id, { exact: true })).toBeVisible()
  const query = page.getByRole('button', { name: '查询结果' })
  await query.click()
  await expect(query).toBeDisabled()
  orgApi.receiptLimited = false
  await expect(query).toBeEnabled()
  await query.click()
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  expect(
    orgApi.reads
      .filter((path) => path.startsWith('/operations/'))
      .every((path) => path === `/operations/${id}`),
  ).toBe(true)
})

test('unknown invitation delivery checks the same receipt without sending again', async ({
  page,
  orgApi,
}) => {
  orgApi.writeStatus = 503
  orgApi.receiptStatus = 'unavailable'
  await orgLogin(page)
  await inviteMember(page)
  const query = page.getByRole('button', { name: '查询结果' })
  await expect(query).toBeVisible()
  const id = orgApi.writes[0].key
  await expect(page.getByText(id, { exact: true })).toBeVisible()
  orgApi.receiptStatus = 'completed'
  orgApi.receiptDelivery = 'failed'
  await query.click()
  await expect(page.getByText(/发送失败/).first()).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  expect(
    orgApi.reads
      .filter((path) => path.startsWith('/operations/'))
      .every((path) => path === `/operations/${id}`),
  ).toBe(true)
})

test('failed manual role receipt restores the draft without another write', async ({
  page,
  orgApi,
}) => {
  orgApi.writeStatus = 503
  orgApi.receiptStatus = 'unavailable'
  await orgLogin(page)
  await prepareGrant(page)
  await confirmGrant(page)
  const query = page.getByRole('button', { name: '查询结果' })
  await expect(query).toBeVisible()
  const id = orgApi.writes[0].key
  orgApi.receiptStatus = 'failed'
  await query.click()
  await page.getByRole('button', { name: '恢复角色草稿' }).click()
  await expect(page.getByRole('checkbox', { name: '组织管理员' })).toBeChecked()
  expect(orgApi.writes).toHaveLength(1)
  expect(
    orgApi.reads
      .filter((path) => path.startsWith('/operations/'))
      .every((path) => path === `/operations/${id}`),
  ).toBe(true)
  orgApi.writeStatus = undefined
  await page.getByRole('button', { name: '核对变更' }).click()
  await confirmGrant(page)
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(2)
  expect(orgApi.writes[1].key).not.toBe(id)
})

test('expired receipt directs to audit without another query', async ({ page, orgApi }) => {
  orgApi.writeStatus = 503
  orgApi.receiptStatus = 'expired'
  await orgLogin(page)
  await prepareGrant(page)
  await confirmGrant(page)
  await expect(page.getByText(/操作回执已过期/)).toBeVisible()
  await expect(page.getByRole('button', { name: '查询结果' })).toHaveCount(0)
  await page.getByRole('button', { name: '查看审计' }).click()
  await expect(page.getByRole('heading', { name: '组织审计' })).toBeVisible()
  await expect(page.getByLabel('操作 ID')).toHaveValue(orgApi.writes[0].key)
  expect(orgApi.writes).toHaveLength(1)
  expect(orgApi.reads.filter((path) => path.startsWith('/operations/'))).toHaveLength(1)
})

test('missing receipt remains unknown and can be queried manually', async ({ page, orgApi }) => {
  orgApi.writeStatus = 503
  orgApi.receiptStatus = 'missing'
  await orgLogin(page)
  await prepareGrant(page)
  await confirmGrant(page)
  await expect(page.getByText(/没有可见的操作回执/)).toBeVisible()
  const query = page.getByRole('button', { name: '查询结果' })
  await expect(query).toBeEnabled()
  const id = orgApi.writes[0].key
  orgApi.receiptStatus = 'completed'
  await query.click()
  await expect(page.getByText('角色已更新', { exact: true })).toBeVisible()
  expect(orgApi.writes).toHaveLength(1)
  expect(
    orgApi.reads
      .filter((path) => path.startsWith('/operations/'))
      .every((path) => path === `/operations/${id}`),
  ).toBe(true)
})
