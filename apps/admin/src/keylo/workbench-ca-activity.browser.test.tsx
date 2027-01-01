import '@/styles/index.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { page } from 'vitest/browser'

import { keyloClient } from './client'
import { keyloQueries, useKeylo } from './store'
import { WorkbenchPanel } from './workbench'

test('工作台显示平台信任域与签发策略创建活动', async () => {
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
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'test',
    },
    scopeVersion: 1,
    deniedPaths: [],
    transitioning: false,
    logoutUncertain: false,
    organizationUncertain: false,
  })
  const common = {
    result: 'success' as const,
    occurred_at: '2026-01-10T00:00:00Z',
    operation_id: crypto.randomUUID(),
  }
  vi.spyOn(keyloClient, 'getWorkbench').mockResolvedValue({
    scope: 'platform',
    welcome_message: '',
    announcement_limit: 1,
    show_activity: true,
    counts: { dictionaries: 0, parameters: 0, announcements: 0 },
    announcements: [],
    recent_activity: [
      {
        ...common,
        id: 'event-1',
        action: 'trust_domain.create',
        target_type: 'trust_domain',
        target_id: 'domain-1',
      },
      {
        ...common,
        id: 'event-2',
        action: 'certificate_profile.create',
        target_type: 'certificate_profile',
        target_id: 'profile-1',
      },
    ],
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <QueryClientProvider client={keyloQueries}>
      <WorkbenchPanel />
    </QueryClientProvider>,
  )
  onTestFinished(() => {
    root.unmount()
    host.remove()
    keyloQueries.clear()
    useKeylo.setState(previous, true)
    vi.restoreAllMocks()
  })
  await expect.element(page.getByText('创建平台信任域', { exact: true })).toBeVisible()
  await expect.element(page.getByText('创建平台证书签发策略', { exact: true })).toBeVisible()
})
