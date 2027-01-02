import { z } from 'zod'

import { lifetimeSchema } from './session-security-contracts'

const text = z.string().min(1)
const organization = z.object({ id: text, name: text })
const platformPermissionSchema = z.enum([
  'platform.accounts.read',
  'platform.accounts.write',
  'platform.announcements.publish',
  'platform.announcements.read',
  'platform.announcements.write',
  'platform.audit.read',
  'platform.dictionaries.delete',
  'platform.dictionaries.read',
  'platform.dictionaries.write',
  'platform.identity_sources.read',
  'platform.identity_sources.write',
  'platform.private_ca.certificates.read',
  'platform.private_ca.certificates.write',
  'platform.private_ca.trust_domains.read',
  'platform.private_ca.trust_domains.write',
  'platform.private_ca.profiles.read',
  'platform.private_ca.profiles.write',
  'platform.workload_identities.read',
  'platform.workload_identities.write',
  'platform.login_statistics.read',
  'platform.parameters.read',
  'platform.parameters.write',
])
export type PlatformPermission = z.infer<typeof platformPermissionSchema>
export const organizationPermissionSchema = z.enum([
  'organization.announcements.publish',
  'organization.announcements.read',
  'organization.announcements.write',
  'organization.approvals.manage',
  'organization.approvals.review',
  'organization.applications.read',
  'organization.applications.write',
  'organization.audit.read',
  'organization.departments.read',
  'organization.departments.write',
  'organization.dictionary_job_statistics.read',
  'organization.dictionary_job_results.delete',
  'organization.dictionaries.delete',
  'organization.dictionaries.export',
  'organization.dictionaries.import',
  'organization.dictionaries.read',
  'organization.dictionaries.write',
  'organization.files.delete',
  'organization.files.download',
  'organization.files.read',
  'organization.files.write',
  'organization.invitations.create',
  'organization.login_statistics.read',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
  'organization.oidc_clients.read',
  'organization.oidc_clients.write',
  'organization.parameters.read',
  'organization.parameters.write',
  'organization.roles.create',
  'organization.roles.read',
  'organization.roles.write',
])
export const bootstrapSchema = z.strictObject({
  installation: z.enum(['ready', 'setup_required', 'unavailable']),
  mode: z.enum(['standalone-admin', 'standalone-iam', 'saas-platform', 'standalone-pki']),
  site_name: text,
  public_url: z.string().nullable(),
  mfa_setup_available: z.boolean(),
  mfa_setup_required: z.boolean(),
  account_email_enabled: z.boolean().optional(),
  modules: z.array(z.string()),
  login_methods: z.array(z.literal('password')),
  api_version: z.literal('1'),
  csrf_token: text,
})
export const sessionSchema = z.object({
  session_id: text.optional(),
  lifetime: lifetimeSchema.optional(),
  is_platform_admin: z.boolean().optional(),
  user: organization.extend({ display_name: text.optional() }),
  organizations: z.array(organization),
  active_organization_id: text.optional(),
  permissions: z.array(organizationPermissionSchema),
  platform_permissions: z.array(platformPermissionSchema),
  csrf_token: text,
})
export const selectedSessionSchema = sessionSchema.required({ active_organization_id: true })
export const pendingSchema = z.object({ verification_id: text, method: z.literal('totp') })
export const installationResultSchema = z.strictObject({
  organization_id: text.nullable(),
  administrator_id: text,
})
export const proofSchema = z.object({ proof: text, expires_in: z.literal(300) })
export const errorSchema = z.object({
  code: text,
  message: z.string(),
  request_id: z.string(),
  verification_id: text.optional(),
  issues: z
    .array(z.object({ path: z.array(z.string()), code: text, message: z.string() }))
    .optional(),
})
export type Bootstrap = z.infer<typeof bootstrapSchema>
export type Session = z.infer<typeof sessionSchema>
export type PendingVerification = z.infer<typeof pendingSchema>
export type ApiFailure = z.infer<typeof errorSchema>
export type LoginRequest = { username: string; password: string }
export type InstallationRequest = {
  installation_credential: string
  recovery_codes?: true
  administrator: LoginRequest
} & (
  | { mode?: undefined; organization_name: string }
  | ({
      mode: 'platform'
      site_name: string
      public_url: string
      totp?: { secret: string; code: string }
    } & (
      | { deployment_mode: 'standalone-admin'; organization_name?: string }
      | {
          deployment_mode: Exclude<Bootstrap['mode'], 'standalone-admin'>
          organization_name?: never
        }
    ))
)

const uniqueIds = z.array(text).refine((ids) => new Set(ids).size === ids.length)
const timestamp = z.iso.datetime({ offset: true })
export const operationIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/)
export const paginationSchema = z.strictObject({
  page: z.number().int().min(1),
  page_size: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
  total_pages: z.number().int().min(0),
})

// 与平台目录的 Rust 查询一致，先拒绝控制字符，再按 Unicode 字符数检查去空白后的搜索词。
const platformDirectorySearch = z.string().transform((value, context) => {
  const trimmed = value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const length = Array.from(trimmed).length
  if (/\p{Cc}/u.test(value) || length < 1 || length > 128) {
    context.addIssue({ code: 'custom', message: '搜索词无效' })
    return z.NEVER
  }
  return trimmed
})

export const platformDirectoryParamsSchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000),
  page_size: z.number().int().min(1).max(100),
  q: platformDirectorySearch.optional(),
  status: z.enum(['active', 'disabled']).optional(),
})
export type PlatformDirectoryParams = z.infer<typeof platformDirectoryParamsSchema>
export const memberSchema = z.strictObject({
  id: text,
  user_id: text,
  name: text,
  status: z.enum(['active', 'disabled']),
})
const roleOwner = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0 && !/[\p{Cc}]/u.test(value))
const roleStatusSchema = z.enum(['active', 'disabled'])
export type RoleStatus = z.infer<typeof roleStatusSchema>
export const roleStatusRequestSchema = z.strictObject({ status: roleStatusSchema })
export const roleSchema = z
  .strictObject({
    id: text,
    name: text,
    status: roleStatusSchema,
    permissions: z
      .array(organizationPermissionSchema)
      .refine((items) => new Set(items).size === items.length),
    grantable: z.boolean(),
    removable: z.boolean(),
    restriction_reason: z
      .enum(['role_not_managed', 'permission_denied', 'delegation_scope', 'role_disabled'])
      .optional(),
    owner_organization_id: roleOwner.optional(),
  })
  .refine(
    (role) =>
      role.owner_organization_id === undefined ||
      (!['keylo-console-org-admin', 'keylo-console-org-member'].includes(role.id) &&
        !['organization_admin', 'organization_member'].includes(role.name)),
  )
  .refine((role) =>
    role.status === 'disabled'
      ? Boolean(role.owner_organization_id) &&
        !role.grantable &&
        !role.removable &&
        ['role_disabled', 'permission_denied', 'delegation_scope'].includes(
          role.restriction_reason ?? '',
        )
      : role.restriction_reason !== 'role_disabled',
  )
export const memberPageSchema = z.strictObject({
  items: z.array(memberSchema),
  pagination: paginationSchema,
})
export const rolePageSchema = z.strictObject({
  items: z.array(roleSchema),
  pagination: paginationSchema,
})
export const memberRolesSchema = z.strictObject({
  member_id: z.string(),
  role_ids: uniqueIds,
  has_protected_roles: z.boolean(),
  protected_roles: z.array(roleSchema),
})
export const invitationRecipientSchema = z
  .string()
  .max(254)
  .regex(z.regexes.html5Email)
  .refine((value) => {
    const separator = value.lastIndexOf('@')
    const local = value.slice(0, separator)
    return (
      separator > 0 &&
      separator <= 64 &&
      !local.startsWith('.') &&
      !local.endsWith('.') &&
      !local.includes('..') &&
      value.slice(separator + 1).includes('.')
    )
  })
export const invitationSchema = z.strictObject({
  id: text,
  recipient: invitationRecipientSchema,
  expires_at: timestamp,
  delivery_status: z.enum(['sent', 'failed']),
})
export const acceptedInvitationSchema = z.strictObject({
  organization_id: text,
  member_id: text,
  user_id: text,
})
export const auditResultSchema = z.enum(['success', 'denied', 'failed'])
export const auditActionFilterSchema = z
  .string()
  .max(80)
  .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
const auditEventSchema = z.strictObject({
  id: z.string(),
  organization_id: z.string(),
  actor_id: z.string(),
  action: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  result: auditResultSchema,
  occurred_at: timestamp,
  request_id: z.string(),
  operation_id: operationIdSchema,
  role_change: z.strictObject({ before: uniqueIds, after: uniqueIds }).optional(),
  role_definition_change: z.strictObject({ before: uniqueIds, after: uniqueIds }).optional(),
})
export const auditPageSchema = z.strictObject({
  items: z.array(auditEventSchema),
  pagination: paginationSchema,
})
export const operationSchema = z.discriminatedUnion('status', [
  z.strictObject({ operation_id: operationIdSchema, status: z.literal('processing') }),
  z.strictObject({
    operation_id: operationIdSchema,
    status: z.literal('completed'),
    resource_id: text,
    audit_event_id: text,
    delivery_status: z.enum(['sent', 'failed']).optional(),
  }),
  z.strictObject({
    operation_id: operationIdSchema,
    status: z.literal('failed'),
    error: errorSchema,
  }),
])

export type OrganizationPermission = z.infer<typeof organizationPermissionSchema>
export type Member = z.infer<typeof memberSchema>
export type Role = z.infer<typeof roleSchema>
export type MemberPage = z.infer<typeof memberPageSchema>
export type MemberRoles = z.infer<typeof memberRolesSchema>
export type Invitation = z.infer<typeof invitationSchema>
export type InvitationRequest = { recipient: string }
export type AcceptInvitationRequest = {
  invitation_credential: string
  username: string
  password: string
}
export type ReplaceRolesRequest = { role_ids: string[] }
export type AuditEvent = z.infer<typeof auditEventSchema>
export type OperationReceipt = z.infer<typeof operationSchema>
export type OperationCompleted = Extract<OperationReceipt, { status: 'completed' }>
export type OperationFailed = Extract<OperationReceipt, { status: 'failed' }>
export type PageParams = { page?: number; page_size?: number }
export type AuditParams = PageParams & {
  operation_id?: string
  request_id?: string
  actor_id?: string
  target_id?: string
  action?: string
  result?: z.infer<typeof auditResultSchema>
  from?: string
  to?: string
}

export const pageParamsSchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
})
const utcQueryTime = z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/)
export const auditParamsSchema = pageParamsSchema.extend({
  operation_id: operationIdSchema.optional(),
  request_id: text.optional(),
  actor_id: text.optional(),
  target_id: text.optional(),
  action: auditActionFilterSchema.optional(),
  result: auditResultSchema.optional(),
  from: utcQueryTime.optional(),
  to: utcQueryTime.optional(),
})
