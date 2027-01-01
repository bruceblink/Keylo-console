import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Member, Role, Session } from './contracts'
import { organizationKey } from './member-queries'
import { MembersPage } from './members'
import { parseRoleFilter } from './role-members-filter'
import { RolesPage } from './roles'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const role: Role = {
  id: 'role-1',
  name: 'organization_member',
  permissions: ['organization.members.read'],
  status: 'active',
  grantable: false,
  removable: false,
  restriction_reason: 'role_not_managed',
}
const member: Member = {
  id: 'member-1',
  user_id: 'user-1',
  name: 'member-example',
  status: 'active',
}
const pagination = { page: 1, page_size: 20, total: 1, total_pages: 1 }
const session: Session = {
  user: { id: 'user-admin', name: 'Admin' },
  organizations: [{ id: org, name: 'Org' }],
  active_organization_id: org,
  permissions: [
    'organization.roles.read',
    'organization.members.read',
    'organization.members.roles.read',
  ],
  platform_permissions: [],
  csrf_token: 'test-csrf',
}

function mount(view: 'roles' | 'members', search = '', permissions = session.permissions) {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', `/organization/${view}${search}`)
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test',
    },
    session: { ...session, permissions },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const roles = vi
    .spyOn(keyloClient, 'listOrganizationRoles')
    .mockResolvedValue({ items: [role], pagination })
  const detail = vi.spyOn(keyloClient, 'getOrganizationRole').mockResolvedValue(role)
  const members = vi
    .spyOn(keyloClient, 'listOrganizationRoleMembers')
    .mockResolvedValue({ items: [member], pagination })
  const all = vi
    .spyOn(keyloClient, 'listOrganizationMembers')
    .mockResolvedValue({ items: [member], pagination })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        {view === 'roles' ? (
          <RolesPage organizationId={org} />
        ) : (
          <MembersPage organizationId={org} />
        )}
      </QueryClientProvider>
    </StrictMode>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    window.history.replaceState(null, '', url)
    vi.restoreAllMocks()
  })
  return { roles, detail, members, all }
}

test('角色详情按需读取并返回键盘焦点', async () => {
  const { detail } = mount('roles')
  const trigger = page.getByRole('button', { name: /查看角色详情/ })
  await expect.element(trigger).toBeVisible()
  expect(detail).not.toHaveBeenCalled()
  trigger.element().focus()
  await userEvent.keyboard('{Enter}')
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect.element(drawer).toBeVisible()
  await expect.element(drawer.getByText(role.id, { exact: true })).toBeVisible()
  expect(detail).toHaveBeenCalledTimes(1)
  await userEvent.keyboard('{Escape}')
  await expect.element(drawer).not.toBeInTheDocument()
  await expect.element(trigger).toHaveFocus()
})

test('角色列表和详情区分本组织自定义与共享角色', async () => {
  const owned = {
    id: 'custom-role',
    name: '参数查看员',
    owner_organization_id: org,
    permissions: role.permissions,
    status: 'active' as const,
    grantable: true,
    removable: true,
  }
  const { roles, detail } = mount('roles')
  roles.mockResolvedValue({ items: [owned, role], pagination })
  detail.mockResolvedValue(owned)
  await expect.element(page.getByText('本组织自定义', { exact: true })).toBeVisible()
  await expect.element(page.getByText('共享角色', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '查看角色详情 参数查看员', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '角色详情' })
  await expect.element(drawer.getByText('本组织自定义', { exact: true })).toBeVisible()
})

test('成员角色选择和核对变更保留角色名称并显示归属', async () => {
  const owned = {
    id: 'custom-role',
    name: '参数查看员',
    owner_organization_id: org,
    permissions: role.permissions,
    status: 'active' as const,
    grantable: true,
    removable: true,
  }
  const { roles } = mount('members', '', [
    ...session.permissions,
    'organization.members.roles.write',
  ])
  roles.mockResolvedValue({ items: [owned], pagination })
  vi.spyOn(keyloClient, 'getMemberRoles').mockResolvedValue({
    data: { member_id: member.id, role_ids: [], has_protected_roles: false, protected_roles: [] },
    etag: `"${'a'.repeat(64)}"`,
  })
  await page.getByRole('button', { name: '管理角色' }).click()
  const dialog = page.getByRole('dialog', { name: '成员角色' })
  const checkbox = dialog.getByRole('checkbox', { name: '参数查看员', exact: true })
  await expect.element(checkbox).toBeVisible()
  await expect.element(dialog.getByText('本组织自定义', { exact: true })).toBeVisible()
  await checkbox.click()
  await dialog.getByRole('button', { name: '核对变更' }).click()
  await expect.element(dialog.getByText('参数查看员', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('本组织自定义', { exact: true })).toBeVisible()
})

test('角色详情 404 允许刷新列表', async () => {
  const { detail } = mount('roles')
  detail.mockRejectedValue(new KeyloError(404, { code: 'not_found', message: '', request_id: '' }))
  await page.getByRole('button', { name: /查看角色详情/ }).click()
  await expect.element(page.getByRole('button', { name: '刷新角色列表' })).toBeVisible()
  await page.getByRole('button', { name: '刷新角色列表' }).click()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
})

test('角色关联成员需要三个权限并按角色请求', async () => {
  const { members, all } = mount('members', '?organization_id=org-first&role_id=role-1')
  await expect.element(page.getByText(member.name, { exact: true })).toBeVisible()
  expect(members).toHaveBeenCalledWith(
    org,
    role.id,
    { page: 1, page_size: 20 },
    expect.any(AbortSignal),
  )
  expect(all).not.toHaveBeenCalled()
})

test('错误组织或权限不足不会回落到全部成员', async () => {
  const { members, all } = mount('members', '?organization_id=other&role_id=role-1')
  await expect.element(page.getByRole('link', { name: '清除筛选' })).toBeVisible()
  expect(members).not.toHaveBeenCalled()
  expect(all).not.toHaveBeenCalled()
})

test('普通查询参数不启用角色筛选，角色绑定参数必须完整有效', () => {
  expect(parseRoleFilter('?runner=browser&view=compact', org)).toBeUndefined()
  expect(parseRoleFilter('?organization_id=org-first&role_id=role-1', org)).toBe('role-1')
  for (const search of [
    '?organization_id=org-first',
    '?role_id=role-1',
    '?organization_id=org-first&role_id=',
    '?organization_id=org-first&role_id=%20',
    '?organization_id=org-first&role_id=role-1&role_id=role-2',
    '?organization_id=org-first&role_id=role-1&extra=1',
    '?organization_id=org-first&role_id=role-1?extra=1',
    '?organization_id=org-first&role_id=%ZZ',
    '?organization_id=org-first&role_id=%00',
  ]) {
    expect(parseRoleFilter(search, org)).toBeNull()
  }
})

test('缺少角色关联读取权限时不请求角色或成员', async () => {
  const { detail, members, all } = mount('members', '?organization_id=org-first&role_id=role-1', [
    'organization.roles.read',
    'organization.members.read',
  ])
  await expect.element(page.getByRole('link', { name: '清除筛选' })).toBeVisible()
  expect(detail).not.toHaveBeenCalled()
  expect(members).not.toHaveBeenCalled()
  expect(all).not.toHaveBeenCalled()
})

test('普通查询参数仍显示组织成员列表', async () => {
  const { detail, members, all } = mount('members', '?runner=browser&view=compact')
  await expect.element(page.getByText(member.name, { exact: true })).toBeVisible()
  expect(all).toHaveBeenCalled()
  expect(detail).not.toHaveBeenCalled()
  expect(members).not.toHaveBeenCalled()
})

test('筛选说明和成员角色弹窗在成员移出后恢复焦点', async () => {
  mount('members', '?organization_id=org-first&role_id=role-1', [
    ...session.permissions,
    'organization.members.roles.write',
  ])
  vi.spyOn(keyloClient, 'getMemberRoles').mockResolvedValue({
    data: { member_id: member.id, role_ids: [], has_protected_roles: false, protected_roles: [] },
    etag: `"${'a'.repeat(64)}"`,
  })
  await expect.element(page.getByText('仅显示直接拥有此角色的组织成员。')).toBeVisible()
  const trigger = page.getByRole('button', { name: '管理角色' })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '成员角色' })
  await expect.element(dialog.getByRole('button', { name: '取消' })).toBeVisible()
  keyloQueries.setQueryData(
    [...organizationKey(org), 'members', 'role', role.id, useKeylo.getState().scopeVersion, {}, 1],
    {
      items: [],
      pagination: { ...pagination, total: 0, total_pages: 0 },
    },
  )
  await expect.element(trigger).not.toBeInTheDocument()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect.element(page.getByRole('link', { name: '清除筛选' })).toHaveFocus()
})

test('筛选成员仍存在时关闭弹窗返回原按钮', async () => {
  mount('members', '?organization_id=org-first&role_id=role-1', [
    ...session.permissions,
    'organization.members.roles.write',
  ])
  vi.spyOn(keyloClient, 'getMemberRoles').mockResolvedValue({
    data: { member_id: member.id, role_ids: [], has_protected_roles: false, protected_roles: [] },
    etag: `"${'a'.repeat(64)}"`,
  })
  const trigger = page.getByRole('button', { name: '管理角色' })
  await trigger.click()
  await page.getByRole('dialog', { name: '成员角色' }).getByRole('button', { name: '取消' }).click()
  await expect.element(trigger).toHaveFocus()
})
