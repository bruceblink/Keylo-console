import { expect, it } from 'vitest'

import { buildAuditFilters, emptyAuditDraft } from './audit-logic'
import { workbenchSchema } from './business-contracts'
import { receiptKey } from './business-receipts'
import type { Session } from './contracts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'
import { platformWorkloadIdentityStatusUpdateSchema } from './platform-workload-identity-contracts'

it('工作负载绑定原因按 UTF-8 字节校验并去除首尾空白', () => {
  const schema = platformWorkloadIdentityStatusUpdateSchema
  expect(schema.parse({ status: 'disabled', reason: '  界  ' })).toEqual({
    status: 'disabled',
    reason: '界',
  })
  expect(schema.safeParse({ status: 'revoked', reason: '😀'.repeat(512) }).success).toBe(true)
  for (const reason of ['', ' ', 'a\0b', '😀'.repeat(513), '\uD800']) {
    expect(schema.safeParse({ status: 'revoked', reason }).success).toBe(false)
  }
  expect(schema.safeParse({ status: 'active' }).success).toBe(false)
  expect(schema.safeParse({ status: 'disabled', extra: true }).success).toBe(false)
})

it('工作负载绑定回执要求平台读写权限', () => {
  const session: Session = {
    user: { id: 'actor', name: 'Admin' },
    organizations: [],
    permissions: [],
    platform_permissions: [
      'platform.workload_identities.read',
      'platform.workload_identities.write',
    ],
    csrf_token: 'csrf',
  }
  const scope = { type: 'platform' } as const
  expect(receiptKey(session, scope, 'workload-identity-status')).toBeDefined()
  for (const permission of session.platform_permissions) {
    expect(
      receiptKey(
        { ...session, platform_permissions: [permission] },
        scope,
        'workload-identity-status',
      ),
    ).toBeUndefined()
  }
})

it('绑定停用和撤销仅允许平台工作台、审计及看板', () => {
  for (const action of ['workload_identity.disable', 'workload_identity.revoke']) {
    const activity = {
      id: 'event',
      action,
      result: 'success',
      target_type: 'workload_identity',
      target_id: 'binding-1',
      occurred_at: '2026-01-01T00:00:00Z',
      operation_id: crypto.randomUUID(),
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
      workbenchSchema.safeParse({ ...shared, scope: 'organization', organization_id: 'org' })
        .success,
    ).toBe(false)
    expect(
      workbenchSchema.safeParse({
        ...shared,
        scope: 'platform',
        recent_activity: [{ ...activity, target_type: 'certificate' }],
      }).success,
    ).toBe(false)
    expect(buildAuditFilters({ ...emptyAuditDraft, action }, 'platform')).toEqual({
      params: { action },
    })
    expect(buildAuditFilters({ ...emptyAuditDraft, action }, 'organization')).toEqual({
      invalid: 'action',
    })
    const insights = {
      range: '7d',
      status: 'available',
      basis: 'recorded_audit_events',
      coverage: 'unknown',
      observed_at: '2026-01-15T00:00:00Z',
      window_start: '2026-01-08T00:00:00Z',
      previous_start: '2026-01-01T00:00:00Z',
      management_users: { current: 1, previous: 0 },
      modules: { total: 1, top: [{ module: 'workload_identities', count: 1 }] },
      recent: [
        {
          id: 'event',
          action,
          module: 'workload_identities',
          result: 'success',
          occurred_at: '2026-01-10T00:00:00Z',
        },
      ],
    }
    expect(
      platformDashboardInsightsSchema.safeParse({ ...insights, scope: 'platform' }).success,
    ).toBe(true)
    expect(
      dashboardInsightsSchema.safeParse({
        ...insights,
        scope: 'organization',
        organization_id: 'org',
      }).success,
    ).toBe(false)
    expect(
      dashboardInsightsSchema.safeParse({
        ...insights,
        recent: [],
        scope: 'organization',
        organization_id: 'org',
      }).success,
    ).toBe(false)
  }
})
