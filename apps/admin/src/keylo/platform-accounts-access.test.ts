import { expect, it } from 'vitest'

import { getConsoleAccess } from './console-routes'
import type { Bootstrap, Session } from './contracts'

const bootstrap: Bootstrap = {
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
}

const session: Session = {
  user: { id: 'user', name: 'User' },
  organizations: [{ id: 'org', name: 'Org' }],
  active_organization_id: 'org',
  permissions: ['organization.members.read'],
  platform_permissions: [],
  csrf_token: 'test',
}

it('全局账号入口仅使用平台权限和资源模块，且不依赖当前组织', () => {
  const platform: Session = { ...session, platform_permissions: ['platform.accounts.read'] }
  expect(getConsoleAccess(bootstrap, session, '/platform/accounts')).toBe('forbidden')
  expect(getConsoleAccess(bootstrap, platform, '/platform/accounts')).toBe('allowed')
  expect(
    getConsoleAccess(
      bootstrap,
      { ...platform, active_organization_id: undefined },
      '/platform/accounts',
    ),
  ).toBe('allowed')
  expect(
    getConsoleAccess(
      { ...bootstrap, modules: ['organization-management'] },
      platform,
      '/platform/accounts',
    ),
  ).toBe('module-disabled')
})
