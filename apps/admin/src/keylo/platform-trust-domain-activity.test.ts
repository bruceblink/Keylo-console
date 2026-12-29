import { expect, it } from 'vitest'

import { buildAuditFilters, emptyAuditDraft } from './audit-logic'
import { workbenchSchema } from './business-contracts'
import { receiptKey } from './business-receipts'
import type { Session } from './contracts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'

it('信任域停用回执只对同时具有平台读写权限的会话开放', () => {
  const session: Session = {
    user: { id: 'actor', name: 'Admin' },
    organizations: [],
    permissions: [],
    platform_permissions: [
      'platform.private_ca.trust_domains.read',
      'platform.private_ca.trust_domains.write',
    ],
    csrf_token: 'csrf',
  }
  const scope = { type: 'platform' } as const
  expect(receiptKey(session, scope, 'trust-domain-disable')).toBeDefined()
  expect(
    receiptKey(
      { ...session, platform_permissions: ['platform.private_ca.trust_domains.read'] },
      scope,
      'trust-domain-disable',
    ),
  ).toBeUndefined()
  expect(
    receiptKey(
      { ...session, platform_permissions: ['platform.private_ca.trust_domains.write'] },
      scope,
      'trust-domain-disable',
    ),
  ).toBeUndefined()
})

it('信任域停用动作仅允许平台工作台和审计筛选', () => {
  const activity = {
    id: 'event',
    action: 'trust_domain.disable',
    result: 'success',
    target_type: 'trust_domain',
    target_id: 'domain-1',
    occurred_at: '2026-01-01T00:00:00Z',
    operation_id: 'operation-12345678',
  }
  const shared = {
    welcome_message: '',
    announcement_limit: 1,
    show_activity: true,
    counts: {},
    announcements: [],
    recent_activity: [activity],
  }
  expect(workbenchSchema.safeParse({ ...shared, scope: 'platform' }).success).toBe(true)
  expect(
    workbenchSchema.safeParse({ ...shared, scope: 'organization', organization_id: 'org' }).success,
  ).toBe(false)
  expect(
    workbenchSchema.safeParse({
      ...shared,
      scope: 'platform',
      recent_activity: [{ ...activity, target_type: 'certificate' }],
    }).success,
  ).toBe(false)
  expect(
    buildAuditFilters({ ...emptyAuditDraft, action: 'trust_domain.disable' }, 'platform'),
  ).toEqual({ params: { action: 'trust_domain.disable' } })
  expect(
    buildAuditFilters({ ...emptyAuditDraft, action: 'trust_domain.disable' }, 'organization'),
  ).toEqual({ invalid: 'action' })
})

it('信任域模块和动作仅允许平台看板', () => {
  const shared = {
    range: '7d',
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: '2026-01-15T00:00:00Z',
    window_start: '2026-01-08T00:00:00Z',
    previous_start: '2026-01-01T00:00:00Z',
    management_users: { current: 1, previous: 0 },
    modules: { total: 1, top: [{ module: 'trust_domains', count: 1 }] },
    recent: [
      {
        id: 'event',
        action: 'trust_domain.disable',
        module: 'trust_domains',
        result: 'success',
        occurred_at: '2026-01-10T00:00:00Z',
      },
    ],
  }
  expect(platformDashboardInsightsSchema.safeParse({ ...shared, scope: 'platform' }).success).toBe(
    true,
  )
  expect(
    dashboardInsightsSchema.safeParse({ ...shared, scope: 'organization', organization_id: 'org' })
      .success,
  ).toBe(false)
  expect(
    dashboardInsightsSchema.safeParse({
      ...shared,
      recent: [],
      scope: 'organization',
      organization_id: 'org',
    }).success,
  ).toBe(false)
})
