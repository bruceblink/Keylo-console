import { expect, it } from 'vitest'

import { buildAuditFilters, emptyAuditDraft } from './audit-logic'
import { workbenchSchema } from './business-contracts'
import { receiptKey } from './business-receipts'
import {
  dashboardInsightsSchema,
  platformDashboardInsightsSchema,
} from './dashboard-insights-contracts'
import {
  platformCertificateIdSchema,
  platformCertificateRevocationSchema,
} from './platform-certificate-contracts'

it('证书撤销原因按去空格后的 UTF-8 字节数校验', () => {
  expect(platformCertificateRevocationSchema.parse({ reason: '  原因  ' })).toEqual({
    reason: '原因',
  })
  expect(
    platformCertificateRevocationSchema.safeParse({ reason: '界'.repeat(682) + 'ab' }).success,
  ).toBe(true)
  expect(platformCertificateRevocationSchema.safeParse({ reason: '界'.repeat(683) }).success).toBe(
    false,
  )
  expect(platformCertificateRevocationSchema.safeParse({ reason: '  ' }).success).toBe(false)
  expect(platformCertificateRevocationSchema.safeParse({ reason: 'a\0b' }).success).toBe(false)
  expect(platformCertificateRevocationSchema.safeParse({ reason: '\ud800' }).success).toBe(false)
})

it('证书 ID 拒绝控制字符和超过 255 UTF-8 字节的值', () => {
  expect(platformCertificateIdSchema.safeParse('界'.repeat(85)).success).toBe(true)
  for (const id of ['', 'a\0b', '界'.repeat(86), '\ud800']) {
    expect(platformCertificateIdSchema.safeParse(id).success).toBe(false)
  }
})

it('证书撤销回执只对同时具有平台读写权限的会话开放', () => {
  const session = {
    user: { id: 'actor', name: 'Admin' },
    organizations: [],
    permissions: [],
    platform_permissions: [
      'platform.private_ca.certificates.read',
      'platform.private_ca.certificates.write',
    ] as const,
    csrf_token: 'csrf',
  }
  const platform = { type: 'platform' } as const
  expect(
    receiptKey(
      { ...session, platform_permissions: [...session.platform_permissions] },
      platform,
      'certificate-revocation',
    ),
  ).toBeDefined()
  expect(
    receiptKey(
      { ...session, platform_permissions: ['platform.private_ca.certificates.read'] },
      platform,
      'certificate-revocation',
    ),
  ).toBeUndefined()
  expect(
    receiptKey(
      { ...session, platform_permissions: ['platform.private_ca.certificates.write'] },
      platform,
      'certificate-revocation',
    ),
  ).toBeUndefined()
})

it('证书撤销动作仅允许平台工作台和审计筛选', () => {
  const activity = {
    id: 'event',
    action: 'certificate.revoke',
    result: 'success',
    target_type: 'certificate',
    target_id: 'cert-1',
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
      recent_activity: [{ ...activity, target_type: 'account' }],
    }).success,
  ).toBe(false)
  expect(
    buildAuditFilters({ ...emptyAuditDraft, action: 'certificate.revoke' }, 'platform'),
  ).toEqual({ params: { action: 'certificate.revoke' } })
  expect(
    buildAuditFilters({ ...emptyAuditDraft, action: 'certificate.revoke' }, 'organization'),
  ).toEqual({ invalid: 'action' })
})

it('证书模块和动作仅允许平台看板', () => {
  const shared = {
    range: '7d',
    status: 'available',
    basis: 'recorded_audit_events',
    coverage: 'unknown',
    observed_at: '2026-01-15T00:00:00Z',
    window_start: '2026-01-08T00:00:00Z',
    previous_start: '2026-01-01T00:00:00Z',
    management_users: { current: 1, previous: 0 },
    modules: { total: 1, top: [{ module: 'certificates', count: 1 }] },
    recent: [
      {
        id: 'event',
        action: 'certificate.revoke',
        module: 'certificates',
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
