import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { ApprovalWorkflowPage } from './approval-workflow'
import { ApprovalsPage } from './approvals'
import { KeyloError, keyloClient } from './client'
import type { Session } from './contracts'
import { InboxRelatedLinks } from './inbox-related-links'
import { PublishedAnnouncementsPage } from './published-announcements'
import { keyloQueries, useKeylo } from './store'

const scope = { type: 'organization' as const, organizationId: 'org-1' }
const etag = `"${'a'.repeat(64)}"`
const session: Session = {
  user: { id: 'user-1', name: 'Alice' },
  organizations: [{ id: scope.organizationId, name: '组织一' }],
  active_organization_id: scope.organizationId,
  permissions: [],
  platform_permissions: [],
  csrf_token: 'csrf',
}

function mount(children: ReactNode, permissions: Session['permissions']) {
  const previous = useKeylo.getState()
  keyloQueries.clear()
  useKeylo.setState({
    session: { ...session, permissions },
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
      csrf_token: 'csrf',
    },
    scopeVersion: 1,
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
    deniedPaths: [],
  })
  const host = document.createElement('div')
  host.style.width = '320px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<QueryClientProvider client={keyloQueries}>{children}</QueryClientProvider>)
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
}

function emptyPage() {
  return { items: [], pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 } }
}

test('消息入口分别检查平台与组织公告权限', async () => {
  mount(<InboxRelatedLinks context="inbox" />, ['organization.announcements.read'])
  useKeylo.getState().setSession({
    ...session,
    permissions: ['organization.announcements.read'],
    platform_permissions: ['platform.announcements.read'],
  })
  await expect
    .element(page.getByRole('link', { name: '公告管理 · 平台' }))
    .toHaveAttribute('href', '/announcement-management/platform')
  await expect
    .element(page.getByRole('link', { name: '公告管理', exact: true }))
    .toHaveAttribute('href', '/announcement-management')
  useKeylo.getState().setSession({ ...session, permissions: ['organization.announcements.read'] })
  await expect.element(page.getByRole('link', { name: '公告管理 · 平台' })).not.toBeInTheDocument()
})

test('空审批页按权限链接公告管理和流程设置', async () => {
  const list = vi.spyOn(keyloClient, 'listOrganizationApprovals').mockResolvedValue(emptyPage())
  mount(<ApprovalsPage scope={scope} />, [
    'organization.announcements.read',
    'organization.announcements.write',
    'organization.approvals.manage',
  ])
  await expect
    .element(page.getByRole('link', { name: '公告管理' }))
    .toHaveAttribute('href', '/announcement-management')
  await expect
    .element(page.getByRole('link', { name: '公告审批流程' }))
    .toHaveAttribute('href', '/organization/approvals/workflow')
  await expect.element(page.getByRole('button', { name: '待我审批' })).not.toBeInTheDocument()
  expect(list.mock.calls[0]?.[1].view).toBe('requested')
})

test('空审批页在权限变化和入口被拒绝后移除对应链接', async () => {
  vi.spyOn(keyloClient, 'listOrganizationApprovals').mockResolvedValue(emptyPage())
  mount(<ApprovalsPage scope={scope} />, [
    'organization.announcements.read',
    'organization.approvals.manage',
    'organization.approvals.review',
  ])
  await expect.element(page.getByRole('link', { name: '公告审批流程' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '待我审批' })).toBeVisible()
  useKeylo.getState().setSession({
    ...session,
    permissions: ['organization.announcements.read'],
  })
  await expect.element(page.getByRole('link', { name: '公告审批流程' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('button', { name: '待我审批' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('link', { name: '公告管理' })).toBeVisible()
  useKeylo.getState().denyPath('/announcement-management')
  await expect.element(page.getByRole('link', { name: '公告管理' })).not.toBeInTheDocument()
  useKeylo.getState().setSession({ ...session, permissions: [] })
  await expect.element(page.getByRole('heading', { name: '审批' })).not.toBeInTheDocument()
})

test('只读公告可阅读和刷新，失败后可重试', async () => {
  const announcement = {
    id: 'notice-1',
    scope: 'organization' as const,
    title: '测试公告',
    body: '公告正文内容',
    published_at: '2026-12-01T00:00:00Z',
    starts_at: null,
    ends_at: null,
  }
  const list = vi
    .spyOn(keyloClient, 'listPublishedOrganizationAnnouncements')
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: 'r1' }),
    )
    .mockResolvedValue({ ...emptyPage(), items: [announcement] })
  mount(<PublishedAnnouncementsPage />, [])
  await page.getByRole('button', { name: '重试' }).click()
  await page.getByRole('button', { name: '查看详情' }).click()
  await expect.element(page.getByRole('dialog').getByText('公告正文内容')).toBeVisible()
  await expect.element(page.getByRole('button', { name: '编辑' })).not.toBeInTheDocument()
  await expect.element(page.getByRole('link', { name: '公告管理' })).not.toBeInTheDocument()
  expect(list).toHaveBeenCalledTimes(2)
})

test('流程设置只向管理者发起请求并可重新读取失败结果', async () => {
  const read = vi
    .spyOn(keyloClient, 'getAnnouncementApprovalWorkflow')
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: 'r1' }),
    )
    .mockResolvedValue({ data: { revision: 1 }, etag })
  mount(<ApprovalWorkflowPage scope={scope} />, ['organization.approvals.manage'])
  await page.getByRole('button', { name: '重试' }).click()
  await expect.element(page.getByRole('textbox', { name: '输入审批人成员标识' })).toBeVisible()
  await expect.element(page.getByRole('button', { name: '保存草稿' })).toBeDisabled()
  expect(read).toHaveBeenCalledTimes(2)
})

test('没有流程管理权限时不读取流程', async () => {
  const read = vi.spyOn(keyloClient, 'getAnnouncementApprovalWorkflow')
  mount(<ApprovalWorkflowPage scope={scope} />, ['organization.announcements.read'])
  await expect.element(page.getByRole('button', { name: '保存草稿' })).not.toBeInTheDocument()
  expect(read).not.toHaveBeenCalled()
})
