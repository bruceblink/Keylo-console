import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Role, Session } from './contracts'
import { RolesPage } from './roles'
import { keyloQueries, useKeylo } from './store'

const org = 'org-first'
const role: Role = {
  id: 'created-role',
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
  permissions: ['organization.roles.read', 'organization.roles.create'],
  platform_permissions: [],
  csrf_token: 'test',
}

function mount(permissions = session.permissions) {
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
    session: { ...session, permissions },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'listOrganizationRoles').mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
  })
  const catalog = vi.spyOn(keyloClient, 'listOrganizationRolePermissions').mockResolvedValue({
    permissions: ['organization.parameters.read'],
  })
  const write = vi.spyOn(keyloClient, 'createOrganizationRole').mockResolvedValue(role)
  const detail = vi.spyOn(keyloClient, 'getOrganizationRole').mockResolvedValue(role)
  const receipt = vi.spyOn(keyloClient, 'getOperation')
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
  return { catalog, write, detail, receipt }
}

async function open() {
  await page.getByRole('button', { name: '创建角色' }).click()
  const dialog = page.getByRole('dialog', { name: '创建角色' })
  await expect.element(dialog.getByRole('checkbox', { name: '查看参数' })).toBeVisible()
  return dialog
}

test('没有创建权限时不读取可委派权限目录', async () => {
  const { catalog, write } = mount(['organization.roles.read'])
  await expect.element(page.getByRole('heading', { name: '角色与权限' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '创建角色' })).not.toBeInTheDocument()
  expect(catalog).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})

test('创建表单验证字段并打开新角色详情', async () => {
  const { catalog, write, detail } = mount()
  await expect.element(page.getByRole('button', { name: '创建角色' })).toBeVisible()
  expect(catalog).not.toHaveBeenCalled()
  const dialog = await open()
  await dialog.getByRole('button', { name: '确认创建' }).click()
  await expect.element(dialog.getByRole('textbox', { name: '角色名称' })).toHaveFocus()
  await dialog.getByRole('textbox', { name: '角色名称' }).fill(' 参数查看员 ')
  await dialog.getByRole('button', { name: '确认创建' }).click()
  await expect.element(dialog.getByRole('checkbox', { name: '查看参数' })).toHaveFocus()
  await dialog.getByRole('checkbox', { name: '查看参数' }).click()
  await dialog.getByRole('button', { name: '确认创建' }).click()
  await expect.element(page.getByRole('dialog', { name: '角色详情' })).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  expect(write.mock.calls[0]?.[1]).toEqual({
    name: '参数查看员',
    permissions: ['organization.parameters.read'],
  })
  expect(detail).toHaveBeenCalledWith(org, role.id, expect.any(AbortSignal))
})

test('重名保留输入，结果未知时只读取回执并打开角色', async () => {
  const { write, receipt } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(409, {
      code: 'role_name_conflict',
      message: 'duplicate',
      request_id: 'req-1',
    }),
  )
  write.mockRejectedValueOnce(
    new KeyloError(0, {
      code: 'network_error',
      message: 'unknown',
      request_id: 'req-2',
    }),
  )
  receipt.mockImplementation(async (id) => ({
    operation_id: id,
    status: 'completed',
    resource_id: role.id,
    audit_event_id: 'event-1',
  }))
  const dialog = await open()
  const name = dialog.getByRole('textbox', { name: '角色名称' })
  await name.fill('参数查看员')
  await dialog.getByRole('checkbox', { name: '查看参数' }).click()
  await dialog.getByRole('button', { name: '确认创建' }).click()
  await expect.element(dialog.getByText('本组织已存在同名角色，请使用其他名称。')).toBeVisible()
  await expect.element(name).toHaveValue('参数查看员')
  await name.fill('参数查看员 ')
  await dialog.getByRole('button', { name: '确认创建' }).click()
  await expect.element(page.getByRole('dialog', { name: '角色详情' })).toBeVisible()
  expect(write).toHaveBeenCalledTimes(2)
  expect(receipt).toHaveBeenCalledTimes(1)
})
