import '@/styles/index.css'

import { m } from '@/paraglide/messages.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { KeyloError, keyloClient } from './client'
import type { Member, Session } from './contracts'
import { MembersPage } from './members'
import { keyloQueries, useKeylo } from './store'

const organizationId = 'org-first'
const member: Member = {
  id: 'member-1',
  user_id: 'user-1',
  name: 'member-example',
  status: 'active',
}
const session: Session = {
  user: { id: 'user-1', name: 'Member' },
  organizations: [{ id: organizationId, name: '测试组织' }],
  active_organization_id: organizationId,
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'test-csrf',
}

function initialize() {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    bootstrap: {
      installation: 'ready',
      mode: 'standalone-admin',
      site_name: 'Keylo',
      public_url: null,
      mfa_setup_available: true,
      mfa_setup_required: false,
      modules: ['resources', 'organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'test-csrf',
    },
    session,
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const list = vi.spyOn(keyloClient, 'listOrganizationMembers').mockResolvedValue({
    items: [member],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <QueryClientProvider client={keyloQueries}>
        <MembersPage organizationId={organizationId} />
      </QueryClientProvider>
    </StrictMode>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  return { list }
}

function trigger() {
  return page.getByRole('button', { name: m.keylo_member_view_detail({ name: member.name }) })
}

test('成员详情按需读取，支持键盘关闭和重新打开', async () => {
  initialize()
  let finish!: (value: Member) => void
  const pending = new Promise<Member>((resolve) => {
    finish = resolve
  })
  const read = vi
    .spyOn(keyloClient, 'getOrganizationMember')
    .mockReturnValueOnce(pending)
    .mockResolvedValue(member)
  await expect.element(trigger()).toBeVisible()
  expect(read).not.toHaveBeenCalled()
  trigger().element().focus()
  await userEvent.keyboard('{Enter}')
  expect(read).toHaveBeenCalledTimes(1)
  await expect
    .element(page.getByRole('dialog', { name: m.keylo_member_detail_title() }))
    .toBeVisible()
  await expect.element(page.getByRole('status')).toBeVisible()
  finish(member)
  await expect.element(page.getByText(member.user_id, { exact: true })).toBeVisible()
  await expect.element(page.getByText(member.id, { exact: true })).toBeVisible()
  expect(read).toHaveBeenCalledWith(organizationId, member.id, expect.any(AbortSignal))
  await userEvent.keyboard('{Escape}')
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(trigger()).toHaveFocus()
  await trigger().click()
  await expect.poll(() => read.mock.calls.length).toBe(2)
})

test('成员不存在时可刷新列表，列表继续可用', async () => {
  const { list } = initialize()
  vi.spyOn(keyloClient, 'getOrganizationMember').mockRejectedValue(
    new KeyloError(404, { code: 'not_found', message: '', request_id: '' }),
  )
  await trigger().click()
  await expect.element(page.getByText(m.keylo_member_detail_unavailable())).toBeVisible()
  await page.getByRole('button', { name: m.keylo_member_refresh_list() }).click()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.poll(() => list.mock.calls.length).toBeGreaterThan(1)
  await expect.element(trigger()).toBeVisible()
})

test('服务失败和限流后可重试详情', async () => {
  initialize()
  const failure = { code: 'unavailable', message: '', request_id: '' }
  const read = vi
    .spyOn(keyloClient, 'getOrganizationMember')
    .mockRejectedValueOnce(new KeyloError(503, failure))
    .mockRejectedValueOnce(new KeyloError(429, failure, 1))
    .mockResolvedValue(member)
  await trigger().click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: m.keylo_member_refresh_detail() }).click()
  await expect.poll(() => read.mock.calls.length).toBe(2)
  const refresh = page.getByRole('button', { name: m.keylo_member_refresh_detail() })
  await expect.element(refresh).toBeDisabled()
  await expect.element(refresh).toBeEnabled()
  await refresh.click()
  await expect.element(page.getByText(member.user_id, { exact: true })).toBeVisible()
})

test('手动刷新详情同步当前成员列表', async () => {
  const { list } = initialize()
  vi.spyOn(keyloClient, 'getOrganizationMember')
    .mockResolvedValueOnce(member)
    .mockResolvedValueOnce({ ...member, status: 'disabled' })
  await trigger().click()
  await expect.element(page.getByText(member.user_id, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_member_refresh_detail() }).click()
  await expect
    .element(
      page
        .getByRole('dialog', { name: '成员详情' })
        .getByText(m.keylo_member_disabled(), { exact: true }),
    )
    .toBeVisible()
  await expect.poll(() => list.mock.calls.length).toBeGreaterThan(1)
})

test('详情权限被撤销时关闭抽屉并清除数据', async () => {
  initialize()
  vi.spyOn(keyloClient, 'getOrganizationMember')
    .mockResolvedValueOnce(member)
    .mockRejectedValueOnce(
      new KeyloError(403, { code: 'permission_denied', message: '', request_id: '' }),
    )
  vi.spyOn(keyloClient, 'session').mockResolvedValue({ ...session, permissions: [] })
  await trigger().click()
  await expect.element(page.getByText(member.user_id, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: m.keylo_member_refresh_detail() }).click()
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(page.getByText(member.user_id, { exact: true })).not.toBeInTheDocument()
})

test('撤权和切换组织后清除旧详情', async () => {
  initialize()
  vi.spyOn(keyloClient, 'getOrganizationMember').mockResolvedValue(member)
  await trigger().click()
  await expect.element(page.getByText(member.user_id, { exact: true })).toBeVisible()
  useKeylo.getState().setSession({
    ...session,
    active_organization_id: 'org-second',
    organizations: [...session.organizations, { id: 'org-second', name: '另一组织' }],
    permissions: [],
  })
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  await expect.element(page.getByText(member.user_id, { exact: true })).not.toBeInTheDocument()
})
