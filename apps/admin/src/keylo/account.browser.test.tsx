import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { AccountArea } from './account'
import { KeyloError, keyloClient } from './client'
import { keyloQueries, useKeylo } from './store'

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
