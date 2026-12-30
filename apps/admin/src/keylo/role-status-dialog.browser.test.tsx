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
const disabled: Role = {
  ...role,
  status: 'disabled',
  grantable: false,
  removable: false,
  restriction_reason: 'role_disabled',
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
const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`

function context(current: Role, count = 2): { data: RoleEditContext; etag: string } {
  return {
    data: {
      role: current,
      delegable_permissions: ['organization.parameters.read'],
      direct_member_count: count,
    },
    etag,
  }
}

function mount(initial: Role = role, permissions = session.permissions) {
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
    items: [initial],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  const detailRead = vi.spyOn(keyloClient, 'getOrganizationRole').mockResolvedValue(initial)
  vi.spyOn(keyloClient, 'session').mockResolvedValue(session)
  const read = vi
    .spyOn(keyloClient, 'getOrganizationRoleEditContext')
    .mockResolvedValue(context(initial))
  const write = vi
    .spyOn(keyloClient, 'replaceOrganizationRoleStatus')
    .mockResolvedValue({ data: initial.status === 'active' ? disabled : role, etag: nextEtag })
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
  return { read, write, detailRead }
}

async function openDetail() {
  await page.getByRole('button', { name: /查看角色详情/ }).click()
  return page.getByRole('dialog', { name: '角色详情' })
}

test('停用需要核对角色与关联成员后明确确认', async () => {
  const { write } = mount()
  const detail = await openDetail()
  await detail.getByRole('button', { name: '停用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await expect.element(dialog.getByText('参数查看员', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('2', { exact: true })).toBeVisible()
  expect(write).not.toHaveBeenCalled()
  await userEvent.keyboard('{Escape}')
  await expect.element(detail.getByRole('button', { name: '停用角色' })).toHaveFocus()
  await detail.getByRole('button', { name: '停用角色' }).click()
  await page
    .getByRole('dialog', { name: '停用角色' })
    .getByRole('button', { name: '确认停用' })
    .click()
  await expect.poll(() => write.mock.calls.length).toBe(1)
  expect(write.mock.calls[0]?.slice(0, 4)).toEqual([org, role.id, 'disabled', etag])
})

test('停用角色显示受保护原因并可核对后启用', async () => {
  const { write } = mount(disabled)
  const detail = await openDetail()
  await expect
    .element(detail.getByText('角色已停用，现有成员绑定保留，暂不授予权限。'))
    .toBeVisible()
  await detail.getByRole('button', { name: '启用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '启用角色' })
  await expect.element(dialog.getByText('2', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '确认启用' }).click()
  await expect.poll(() => write.mock.calls.length).toBe(1)
  expect(write.mock.calls[0]?.slice(0, 4)).toEqual([org, role.id, 'active', etag])
})

test('版本冲突保留原启停方向并要求重新核对', async () => {
  const { read, write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, {
      code: 'version_conflict',
      message: '',
      request_id: 'r1',
    }),
  )
  const detail = await openDetail()
  await detail.getByRole('button', { name: '停用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await expect.element(dialog.getByText('2', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await expect.element(dialog.getByText(/角色状态或关联成员已变化/)).toBeVisible()
  read.mockResolvedValueOnce(context(disabled, 3))
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByText('3', { exact: true })).toBeVisible()
  await expect.element(dialog.getByRole('button', { name: '确认停用' })).toBeDisabled()
  expect(write).toHaveBeenCalledTimes(1)
})

test('重新核对失败后显示错误，限流结束后可以恢复', async () => {
  const { read, write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r1' }),
  )
  read
    .mockResolvedValueOnce(context(role))
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: 'r3' }),
    )
    .mockRejectedValueOnce(
      new KeyloError(429, { code: 'rate_limited', message: '', request_id: 'r2' }, 1),
    )
    .mockResolvedValueOnce(context(role, 3))
  const detail = await openDetail()
  await detail.getByRole('button', { name: '停用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByText('2', { exact: true })).not.toBeInTheDocument()
  await expect.element(dialog.getByRole('alert').first()).toBeVisible()
  await expect.element(dialog.getByRole('button', { name: '重新核对' })).toBeEnabled()
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByRole('button', { name: '重新核对' })).toBeEnabled()
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByText('3', { exact: true })).toBeVisible()
  await expect.element(dialog.getByRole('button', { name: '确认停用' })).toBeEnabled()
  expect(write).toHaveBeenCalledTimes(1)
})

test('重新核对失去权限后禁止继续提交或重试', async () => {
  const { read, write } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(412, { code: 'version_conflict', message: '', request_id: 'r1' }),
  )
  read
    .mockResolvedValueOnce(context(role))
    .mockRejectedValueOnce(
      new KeyloError(403, { code: 'forbidden', message: '', request_id: 'r2' }),
    )
  const detail = await openDetail()
  await detail.getByRole('button', { name: '停用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await dialog.getByRole('button', { name: '重新核对' }).click()
  await expect.element(dialog.getByText('2', { exact: true })).not.toBeInTheDocument()
  await expect.element(dialog.getByRole('button', { name: '重新核对' })).not.toBeInTheDocument()
  await expect.element(dialog.getByRole('button', { name: '确认停用' })).not.toBeInTheDocument()
  expect(write).toHaveBeenCalledTimes(1)
})

test('未知结果只查询原回执，成功后关闭确认并刷新详情', async () => {
  const { write, detailRead } = mount()
  write.mockRejectedValueOnce(
    new KeyloError(0, { code: 'network_error', message: '', request_id: 'r1' }),
  )
  const receipt = vi
    .spyOn(keyloClient, 'getOperation')
    .mockRejectedValueOnce(
      new KeyloError(404, { code: 'not_found', message: '', request_id: 'r2' }),
    )
    .mockImplementationOnce(async (id) => ({
      operation_id: id,
      status: 'completed',
      resource_id: role.id,
      audit_event_id: 'event-1',
    }))
  const detail = await openDetail()
  await detail.getByRole('button', { name: '停用角色' }).click()
  const dialog = page.getByRole('dialog', { name: '停用角色' })
  await dialog.getByRole('button', { name: '确认停用' }).click()
  await expect.element(dialog.getByRole('button', { name: '查询结果' })).toBeVisible()
  detailRead.mockResolvedValue(disabled)
  await dialog.getByRole('button', { name: '查询结果' }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  await expect.element(detail.getByRole('button', { name: '启用角色' })).toBeVisible()
  expect(write).toHaveBeenCalledTimes(1)
  expect(receipt).toHaveBeenCalledTimes(2)
  expect(receipt.mock.calls[0]?.[0]).toBe(receipt.mock.calls[1]?.[0])
})

test('缺少成员角色写权限时不显示启停操作', async () => {
  mount(
    disabled,
    session.permissions.filter((p) => p !== 'organization.members.roles.write'),
  )
  const detail = await openDetail()
  await expect.element(detail.getByRole('button', { name: '启用角色' })).not.toBeInTheDocument()
})
