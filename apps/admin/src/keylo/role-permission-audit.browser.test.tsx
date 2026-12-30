import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { AuditPage } from './audit'
import { keyloClient } from './client'
import { keyloQueries, useKeylo } from './store'

const event = {
  id: 'event-1',
  organization_id: 'org-first',
  actor_id: 'actor-1',
  action: 'role.replace',
  target_type: 'role',
  target_id: 'role-1',
  result: 'success' as const,
  occurred_at: '2026-12-26T12:00:00Z',
  request_id: 'request-1',
  operation_id: 'operation-1234567890',
}

function mount(
  events: (Omit<typeof event, 'result'> & { result: 'success' | 'failed' | 'denied' } & Record<
      string,
      unknown
    >)[],
) {
  const previous = useKeylo.getState()
  const url = window.location.href
  window.history.replaceState(null, '', '/organization/audit')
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
    session: {
      user: { id: 'admin', name: 'Admin' },
      organizations: [{ id: 'org-first', name: '测试组织' }],
      active_organization_id: 'org-first',
      permissions: ['organization.audit.read', 'organization.roles.read'],
      platform_permissions: [],
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const read = vi.spyOn(keyloClient, 'listOrganizationAuditEvents').mockResolvedValue({
    items: events,
    pagination: { page: 1, page_size: 20, total: events.length, total_pages: 1 },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <AuditPage organizationId="org-first" />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    window.history.replaceState(null, '', url)
    vi.restoreAllMocks()
  })
  const switchOrganization = () => {
    const session = useKeylo.getState().session!
    useKeylo.setState({
      session: {
        ...session,
        organizations: [...session.organizations, { id: 'org-second', name: '第二组织' }],
        active_organization_id: 'org-second',
      },
      scopeVersion: 2,
    })
    read.mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
    })
    root.render(
      <QueryClientProvider client={keyloQueries}>
        <AuditPage organizationId="org-second" />
      </QueryClientProvider>,
    )
  }
  return { read, switchOrganization }
}

async function openDetails(index = 0) {
  await page.getByRole('button', { name: '查看详情' }).nth(index).click()
  return page.getByRole('dialog')
}

test('角色权限变更显示前后、增加、移除和未知历史权限', async () => {
  mount([
    {
      ...event,
      role_definition_change: {
        before: ['organization.parameters.read', 'historical.permission'],
        after: ['organization.dictionaries.read', 'historical.permission'],
      },
    },
  ])
  const dialog = await openDetails()
  await expect.element(dialog.getByText('变更前权限', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('变更后权限', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('增加的权限', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('移除的权限', { exact: true })).toBeVisible()
  await expect
    .element(dialog.getByText('historical.permission', { exact: true }).first())
    .toBeVisible()
  await expect.element(dialog.getByText('查看参数', { exact: true }).first()).toBeVisible()
  await expect.element(dialog.getByText('查看字典', { exact: true }).first()).toBeVisible()
})

test('空权限集合显示无，旧行和失败事件不显示权限变更', async () => {
  mount([
    { ...event, role_definition_change: { before: [], after: [] } },
    { ...event, id: 'event-2' },
    {
      ...event,
      id: 'event-3',
      result: 'failed',
      role_definition_change: { before: [], after: ['historical.permission'] },
    },
  ])
  const dialog = await openDetails()
  await expect.element(dialog.getByText('无', { exact: true }).first()).toBeVisible()
  await userEvent.keyboard('{Escape}')
  const old = await openDetails(1)
  await expect.element(old.getByText('变更前权限', { exact: true })).not.toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  const failed = await openDetails(2)
  await expect.element(failed.getByText('变更前权限', { exact: true })).not.toBeInTheDocument()
})

test('成员角色变更继续按角色 ID 显示', async () => {
  mount([
    {
      ...event,
      action: 'member.roles.replace',
      role_change: {
        before: ['keylo-console-org-member'],
        after: ['keylo-console-org-admin'],
      },
    },
  ])
  const dialog = await openDetails()
  await expect.element(dialog.getByText('变更前角色', { exact: true })).toBeVisible()
  await expect.element(dialog.getByText('普通成员', { exact: true }).first()).toBeVisible()
  await expect.element(dialog.getByText('组织管理员', { exact: true }).first()).toBeVisible()
  await expect.element(dialog.getByText('变更前权限', { exact: true })).not.toBeInTheDocument()
})

test('切换组织后不显示上一组织的角色权限审计', async () => {
  const { read, switchOrganization } = mount([
    {
      ...event,
      role_definition_change: {
        before: ['organization.parameters.read'],
        after: ['organization.dictionaries.read'],
      },
    },
  ])
  await openDetails()
  await userEvent.keyboard('{Escape}')
  switchOrganization()
  await expect.element(page.getByText('没有符合条件的审计记录。', { exact: true })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '查看详情' })).not.toBeInTheDocument()
  expect(read).toHaveBeenCalledWith('org-second', expect.anything(), expect.anything())
})

test('撤销角色读取权限后关闭快照并清除权限名称', async () => {
  const { read } = mount([
    {
      ...event,
      role_definition_change: {
        before: ['organization.parameters.read'],
        after: ['organization.dictionaries.read'],
      },
    },
  ])
  const dialog = await openDetails()
  await expect.element(dialog.getByText('查看参数', { exact: true }).first()).toBeVisible()
  read.mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 },
  })
  const store = useKeylo.getState()
  const session = store.session!
  store.setSession({ ...session, permissions: ['organization.audit.read'] })
  await expect.element(page.getByText('没有符合条件的审计记录。', { exact: true })).toBeVisible()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(page.getByText('查看参数', { exact: true })).not.toBeInTheDocument()
  await expect.element(page.getByText('查看字典', { exact: true })).not.toBeInTheDocument()
  expect(read).toHaveBeenCalledTimes(2)
})
