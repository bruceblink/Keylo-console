import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Role, Session } from './contracts'
import type { RoleEditContext } from './role-create-contracts'
import { RolesPage } from './roles'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const role: Role = {
  id: 'owned-role',
  name: '参数查看员',
  owner_organization_id: org,
  permissions: ['organization.parameters.read'],
  status: 'active',
  grantable: true,
  removable: true,
}
const session: Session = {
  user: { id: 'admin', name: 'Admin' },
  organizations: [{ id: org, name: '测试组织' }],
  active_organization_id: org,
  permissions: [
    'organization.roles.read',
    'organization.roles.write',
    'organization.members.read',
    'organization.members.roles.read',
    'organization.members.roles.write',
  ],
  platform_permissions: [],
  csrf_token: 'test',
}
const context: { data: RoleEditContext; etag: string } = {
  data: {
    role,
    delegable_permissions: ['organization.parameters.read'],
    direct_member_count: 2,
  },
  etag: `"${'a'.repeat(64)}"`,
}

function mount() {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', '/organization/roles')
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
    session,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'listOrganizationRoles').mockResolvedValue({
    items: [role],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  vi.spyOn(keyloClient, 'getOrganizationRole').mockResolvedValue(role)
  const read = vi.spyOn(keyloClient, 'getOrganizationRoleEditContext').mockResolvedValue(context)
  const write = vi.spyOn(keyloClient, 'replaceOrganizationRole')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <RolesPage organizationId={org} />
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
  return { read, write }
}

async function openEditor() {
  await page.getByRole('button', { name: /查看角色详情/ }).click()
  await page.getByRole('button', { name: '编辑角色' }).click()
  const dialog = page.getByRole('dialog', { name: '编辑角色' })
  await expect.element(dialog.getByRole('textbox', { name: '角色名称' })).toHaveValue(role.name)
  return dialog
}

test('重名后连续输入保留编辑状态，重新核对才可保存', async () => {
  const { write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(409, { code: 'role_name_conflict', message: '', request_id: 'r1' }),
  )
  const dialog = await openEditor()
  await dialog.getByRole('textbox', { name: '角色名称' }).fill('重复名称')
  await dialog.getByRole('button', { name: '核对变更' }).click()
  await dialog.getByRole('button', { name: '确认保存' }).click()
  const name = dialog.getByRole('textbox', { name: '角色名称' })
  await expect.element(name).toHaveFocus()
  await name.fill('N')
  await userEvent.keyboard('ew')
  await expect.element(name).toHaveValue('New')
  await expect.element(dialog.getByRole('button', { name: '核对变更' })).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
})

test('版本变化保留草稿，读取失败可重试并须重新核对', async () => {
  const { read, write } = mount()
  read
    .mockResolvedValueOnce(context)
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: 'r2' }),
    )
    .mockResolvedValueOnce({
      ...context,
      data: { ...context.data, role: { ...role, name: '最新名称' }, direct_member_count: 3 },
      etag: `"${'b'.repeat(64)}"`,
    })
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r3' }),
  )
  const dialog = await openEditor()
  await dialog.getByRole('textbox', { name: '角色名称' }).fill('我的草稿')
  await dialog.getByRole('button', { name: '核对变更' }).click()
  await dialog.getByRole('button', { name: '确认保存' }).click()
  await expect.element(dialog.getByText('角色或关联成员已变化，请核对最新版本。')).toBeVisible()
  await expect.element(dialog.getByRole('textbox', { name: '角色名称' })).toHaveValue('我的草稿')
  await dialog.getByRole('button', { name: '重试' }).click()
  await expect.element(dialog.getByText('最新名称')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByRole('heading', { name: '核对角色变更' })).toBeVisible()
  await expect.element(dialog.getByText('最新名称')).toBeVisible()
  await expect.element(dialog.getByText('我的草稿')).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
})
