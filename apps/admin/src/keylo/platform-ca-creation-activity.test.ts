import { describe, expect, it } from 'vitest'

import { buildAuditFilters, emptyAuditDraft } from './audit-logic'
import { workbenchSchema } from './business-contracts'
import { receiptKey } from './business-receipts'
import type { Session } from './contracts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'

describe('平台私有 CA 创建活动', () => {
  it.each([
    ['trust_domain.create', 'trust_domain', 'trust_domains'],
    ['certificate_profile.create', 'certificate_profile', 'certificate_profiles'],
  ])('%s 仅属于平台对应目标和看板模块', (action, target_type, module) => {
    const activity = {
      id: 'event',
      action,
      result: 'success',
      target_type,
      target_id: 'resource-1',
      occurred_at: '2026-01-10T00:00:00Z',
      operation_id: crypto.randomUUID(),
    }
    const workbench = {
      welcome_message: '',
      announcement_limit: 1,
      show_activity: true,
      counts: {},
      announcements: [],
      recent_activity: [activity],
    }
    expect(workbenchSchema.safeParse({ ...workbench, scope: 'platform' }).success).toBe(true)
    expect(
      workbenchSchema.safeParse({ ...workbench, scope: 'organization', organization_id: 'org' })
        .success,
    ).toBe(false)
    expect(
      workbenchSchema.safeParse({
        ...workbench,
        scope: 'platform',
        recent_activity: [{ ...activity, target_type: 'account' }],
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
      modules: { total: 1, top: [{ module, count: 1 }] },
      recent: [
        { id: 'event', action, module, result: 'success', occurred_at: activity.occurred_at },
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
  })

  it('策略创建回执还要求信任域读取权限', () => {
    const session: Session = {
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [
        'platform.private_ca.profiles.read',
        'platform.private_ca.profiles.write',
        'platform.private_ca.trust_domains.read',
      ],
      csrf_token: 'csrf',
    }
    expect(receiptKey(session, { type: 'platform' }, 'certificate-profile-create')).toBeDefined()
    expect(
      receiptKey(
        { ...session, platform_permissions: session.platform_permissions.slice(0, 2) },
        { type: 'platform' },
        'certificate-profile-create',
      ),
    ).toBeUndefined()
  })
})
