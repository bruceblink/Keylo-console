import { describe, expect, it } from 'vitest'

import { workbenchSchema } from './business-contracts'
import { receiptKey } from './business-receipts'
import type { Session } from './contracts'
import { platformDashboardInsightsSchema } from './dashboard-insights-contracts'

describe('平台身份源创建和维护记录', () => {
  it.each(['identity_source.create', 'identity_source.replace'])(
    '%s 仅接受公开审计字段',
    (action) => {
      const event = {
        id: 'event',
        action,
        result: 'success',
        target_type: 'identity_source',
        target_id: 'source-1',
        occurred_at: '2026-01-10T00:00:00Z',
        operation_id: crypto.randomUUID(),
      }
      const workbench = {
        scope: 'platform',
        welcome_message: '',
        announcement_limit: 1,
        show_activity: true,
        counts: {},
        announcements: [],
        recent_activity: [event],
      }
      expect(workbenchSchema.safeParse(workbench).success).toBe(true)
      expect(
        workbenchSchema.safeParse({
          ...workbench,
          recent_activity: [{ ...event, client_secret: 'example-only' }],
        }).success,
      ).toBe(false)
      expect(
        workbenchSchema.safeParse({
          ...workbench,
          recent_activity: [{ ...event, target_type: 'account' }],
        }).success,
      ).toBe(false)
      const insight = {
        scope: 'platform',
        range: '7d',
        status: 'available',
        basis: 'recorded_audit_events',
        coverage: 'unknown',
        observed_at: '2026-01-15T00:00:00Z',
        window_start: '2026-01-08T00:00:00Z',
        previous_start: '2026-01-01T00:00:00Z',
        management_users: { current: 1, previous: 0 },
        modules: { total: 1, top: [{ module: 'identity_sources', count: 1 }] },
        recent: [
          {
            id: 'event',
            action,
            module: 'identity_sources',
            result: 'success',
            occurred_at: event.occurred_at,
          },
        ],
      }
      expect(platformDashboardInsightsSchema.safeParse(insight).success).toBe(true)
      expect(
        platformDashboardInsightsSchema.safeParse({
          ...insight,
          recent: [{ ...insight.recent[0], client_secret: 'example-only' }],
        }).success,
      ).toBe(false)
    },
  )

  it('创建和更新回执要求身份源读写权限', () => {
    const session: Session = {
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: ['platform.identity_sources.read', 'platform.identity_sources.write'],
      csrf_token: 'test',
    }
    for (const resource of ['identity-source-create', 'identity-source-update'] as const) {
      expect(receiptKey(session, { type: 'platform' }, resource)).toBeDefined()
      expect(
        receiptKey(
          { ...session, platform_permissions: session.platform_permissions.slice(0, 1) },
          { type: 'platform' },
          resource,
        ),
      ).toBeUndefined()
    }
  })
})
