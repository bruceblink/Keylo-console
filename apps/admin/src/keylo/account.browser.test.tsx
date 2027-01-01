import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { AccountArea, AccountPermissions } from './account'
import { KeyloError, keyloClient } from './client'
import { keyloQueries, useKeylo } from './store'

test('窄屏权限按范围分组并支持键盘展开和收起', async () => {
  const host = document.createElement('div')
  host.style.cssText = 'width:320px;max-width:100%;'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <AccountPermissions
      locked={false}
      session={{
        user: { id: 'test', name: 'Example' },
        organizations: [{ id: 'org', name: 'Example organization' }],
        active_organization_id: 'org',
        permissions: ['organization.members.read', 'organization.invitations.create'],
        platform_permissions: ['platform.accounts.read'],
        csrf_token: 'test',
      }}
    />,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  await expect.element(page.getByText('2 项权限')).toBeVisible()
  const groups = host.querySelectorAll('details')
  expect(groups).toHaveLength(2)
  expect(groups[0].open).toBe(false)
  groups[0].querySelector('summary')!.focus()
  await userEvent.keyboard('{Enter}')
  expect(groups[0].open).toBe(true)
  expect(groups[1].open).toBe(false)
  await expect.element(page.getByText('查看组织成员')).toBeVisible()
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
  await userEvent.keyboard('{Space}')
  expect(groups[0].open).toBe(false)
})

test('窄屏账户页仅显示一次登录用户名，资料失败后仍可切换组织和重试', async () => {
  const previous = useKeylo.getState()
  const username = `keylo-e2e-${'a'.repeat(32)}`
  const profile = {
    user_id: 'user-1',
    username,
    display_name: null,
    email_verified: true,
    totp_enabled: false,
    passkey_enabled: false,
    created_at: '2026-12-01T00:00:00Z',
  }
  keyloQueries.clear()
  useKeylo.setState({
    session: {
      user: { id: 'user-1', name: username },
      organizations: [{ id: 'org-1', name: 'Organization'.repeat(8) }],
      active_organization_id: 'org-1',
      permissions: [],
      platform_permissions: [],
      csrf_token: 'test',
    },
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
    scopeVersion: 1,
  })
  const read = vi
    .spyOn(keyloClient, 'getMyProfile')
    .mockRejectedValueOnce(
      new KeyloError(503, { code: 'unavailable', message: '', request_id: 'req' }),
    )
    .mockResolvedValue({ data: profile, etag: `"${'a'.repeat(64)}"` })
  const host = document.createElement('div')
  host.style.cssText =
    'width:375px;max-width:100%;container-type:inline-size;container-name:content'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <AccountArea account />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  await expect.element(page.getByRole('heading', { name: '组织选择' })).toBeVisible()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: '重试' }).click()
  await expect.element(page.getByText(username, { exact: true })).toBeVisible()
  expect(host.querySelectorAll('dd').length).toBeGreaterThan(0)
  expect(host.textContent.split(username).length).toBe(2)
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
  expect(read).toHaveBeenCalledTimes(2)
})

test('概览先提供组织选择和权限入口，并保留自定义欢迎语与公告', async () => {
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
      csrf_token: 'test',
    },
    session: {
      user: { id: 'user-1', name: 'Overview user' },
      organizations: [
        { id: 'org-1', name: 'First organization' },
        { id: 'org-2', name: 'Second organization' },
      ],
      active_organization_id: 'org-1',
      permissions: ['organization.members.read'],
      platform_permissions: [],
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  vi.spyOn(keyloClient, 'getOrganizationWorkbench').mockResolvedValue({
    scope: 'organization',
    organization_id: 'org-1',
    welcome_message: '自定义欢迎语',
    announcement_limit: 1,
    show_activity: true,
    announcements: [],
    recent_activity: [],
    counts: {},
  })
  const host = document.createElement('div')
  host.style.cssText =
    'width:320px;max-width:100%;container-type:inline-size;container-name:content'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <AccountArea account={false} />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  await expect.element(page.getByText('自定义欢迎语')).toBeVisible()
  await expect.element(page.getByLabelText('当前组织')).toBeVisible()
  await expect.element(page.getByRole('heading', { name: '公告' })).toBeVisible()
  await expect.element(page.getByRole('heading', { name: '本人近期活动' })).toBeVisible()
  expect(host.textContent).not.toContain('Overview user')
  const permissions = host.querySelector('details')!
  expect(permissions.open).toBe(false)
  await userEvent.click(permissions.querySelector('summary')!)
  await expect.element(page.getByRole('heading', { name: '组织权限' })).toBeVisible()
  expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth)
})
