import { z } from 'zod'

import { utcMicros } from './announcement-logic'
import { dashboardRangeSchema, dashboardWindowBounds } from './dashboard-contracts'

const modules = [
  'accounts',
  'approval_workflows',
  'approvals',
  'announcements',
  'certificates',
  'trust_domains',
  'certificate_profiles',
  'workload_identities',
  'dictionaries',
  'files',
  'invitations',
  'identity_sources',
  'jobs',
  'members',
  'parameters',
  'other',
] as const
const moduleSchema = z.enum(modules)
export type DashboardModule = z.infer<typeof moduleSchema>

const actionModules = {
  'account.enable': 'accounts',
  'account.disable': 'accounts',
  'account.profile.replace': 'accounts',
  'identity_source.enable': 'identity_sources',
  'identity_source.disable': 'identity_sources',
  'identity_source.create': 'identity_sources',
  'identity_source.replace': 'identity_sources',
  'certificate.revoke': 'certificates',
  'certificate.renewal_recover': 'certificates',
  'trust_domain.disable': 'trust_domains',
  'trust_domain.create': 'trust_domains',
  'certificate_profile.activate': 'certificate_profiles',
  'certificate_profile.create': 'certificate_profiles',
  'workload_identity.disable': 'workload_identities',
  'workload_identity.revoke': 'workload_identities',
  'workload_identity.create': 'workload_identities',
  'approval.workflow.draft': 'approval_workflows',
  'approval.workflow.publish': 'approval_workflows',
  'approval.workflow.deactivate': 'approval_workflows',
  'approval.submit': 'approvals',
  'approval.approve': 'approvals',
  'approval.reject': 'approvals',
  'approval.withdraw': 'approvals',
  'approval.expire': 'approvals',
  'approval.execute': 'approvals',
  'announcement.create': 'announcements',
  'announcement.replace': 'announcements',
  'announcement.publish': 'announcements',
  'announcement.withdraw': 'announcements',
  'announcement.reopen': 'announcements',
  'announcement.archive': 'announcements',
  'dictionary.create': 'dictionaries',
  'dictionary.replace': 'dictionaries',
  'dictionary.delete': 'dictionaries',
  'dictionary.import': 'dictionaries',
  'file.create': 'files',
  'file.delete': 'files',
  'invitation.create': 'invitations',
  'job.create': 'jobs',
  'job.cancel': 'jobs',
  'job.result.delete': 'jobs',
  'member.roles.replace': 'members',
  'department.create': 'members',
  'department.replace': 'members',
  'department.disable': 'members',
  'department.enable': 'members',
  'role.create': 'members',
  'role.replace': 'members',
  'role.disable': 'members',
  'role.enable': 'members',
  'parameter.replace': 'parameters',
  'parameter.reset': 'parameters',
} as const satisfies Record<string, DashboardModule>
export type DashboardAction = keyof typeof actionModules

const platformActions = new Set<DashboardAction>([
  'account.enable',
  'account.disable',
  'account.profile.replace',
  'identity_source.enable',
  'identity_source.disable',
  'identity_source.create',
  'identity_source.replace',
  'certificate.revoke',
  'certificate.renewal_recover',
  'trust_domain.disable',
  'trust_domain.create',
  'certificate_profile.activate',
  'certificate_profile.create',
  'workload_identity.disable',
  'workload_identity.revoke',
  'workload_identity.create',
  'dictionary.create',
  'dictionary.replace',
  'dictionary.delete',
  'parameter.replace',
  'announcement.create',
  'announcement.replace',
  'announcement.publish',
  'announcement.withdraw',
  'announcement.reopen',
  'announcement.archive',
])
const platformModules = new Set<DashboardModule>([
  'accounts',
  'identity_sources',
  'certificates',
  'trust_domains',
  'certificate_profiles',
  'workload_identities',
  'dictionaries',
  'parameters',
  'announcements',
  'other',
])
const count = z.number().int().min(0)
const timestamp = z.iso
  .datetime({ offset: true })
  .regex(/(?:Z|\+00:00)$/)
  .refine((value) => utcMicros(value) !== undefined)
const actionSchema = z
  .string()
  .refine((value): value is DashboardAction => Object.hasOwn(actionModules, value))
const eventSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  action: actionSchema,
  module: moduleSchema,
  result: z.enum(['success', 'failed', 'denied']),
  occurred_at: timestamp,
})
const fields = {
  range: dashboardRangeSchema,
  status: z.literal('available'),
  basis: z.literal('recorded_audit_events'),
  coverage: z.literal('unknown'),
  observed_at: timestamp,
  window_start: timestamp,
  previous_start: timestamp,
  management_users: z.strictObject({ current: count, previous: count }),
  modules: z.strictObject({
    total: count,
    top: z
      .array(z.strictObject({ module: moduleSchema, count: z.number().int().positive() }))
      .max(5),
  }),
  recent: z.array(eventSchema).max(10),
}
type Insights = z.infer<ReturnType<typeof insightsSchema>>

function validInsights(value: Insights) {
  const bounds = dashboardWindowBounds(value)
  const end = utcMicros(value.observed_at)
  if (!bounds || end === undefined || value.management_users.current > value.modules.total) {
    return false
  }
  const { top, total } = value.modules
  const topCount = top.reduce((sum, item) => sum + item.count, 0)
  if (
    new Set(top.map((item) => item.module)).size !== top.length ||
    (value.scope === 'platform'
      ? top.some((item) => !platformModules.has(item.module))
      : top.some((item) =>
          [
            'accounts',
            'identity_sources',
            'certificates',
            'trust_domains',
            'certificate_profiles',
            'workload_identities',
          ].includes(item.module),
        )) ||
    topCount > total ||
    (top.length < 5 && topCount !== total) ||
    !top.every((item, index) => {
      const previous = index === 0 ? undefined : top[index - 1]
      return (
        !previous ||
        previous.count > item.count ||
        (previous.count === item.count && previous.module < item.module)
      )
    }) ||
    value.recent.length > total ||
    new Set(value.recent.map((item) => item.id)).size !== value.recent.length
  ) {
    return false
  }
  return value.recent.every((item, index) => {
    const time = utcMicros(item.occurred_at)
    const previous = index === 0 ? undefined : value.recent[index - 1]
    const previousTime = previous && utcMicros(previous.occurred_at)
    return (
      time !== undefined &&
      time >= bounds.start &&
      time < end &&
      actionModules[item.action] === item.module &&
      (value.scope === 'platform' ||
        ![
          'accounts',
          'identity_sources',
          'certificates',
          'trust_domains',
          'certificate_profiles',
          'workload_identities',
        ].includes(item.module)) &&
      (value.scope !== 'platform' ||
        (platformActions.has(item.action) && item.result !== 'denied')) &&
      (previousTime === undefined ||
        previousTime > time ||
        (previousTime === time && previous!.id > item.id))
    )
  })
}

function insightsSchema() {
  return z.strictObject({ scope: z.enum(['organization', 'platform']), ...fields })
}

export const dashboardInsightsSchema = insightsSchema()
  .extend({ scope: z.literal('organization'), organization_id: z.string().min(1) })
  .refine(validInsights)
export const platformDashboardInsightsSchema = insightsSchema()
  .extend({ scope: z.literal('platform') })
  .refine(validInsights)

export type DashboardInsights = z.infer<typeof dashboardInsightsSchema>
export type PlatformDashboardInsights = z.infer<typeof platformDashboardInsightsSchema>
