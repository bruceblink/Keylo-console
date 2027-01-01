import { z } from 'zod'

import { operationIdSchema, paginationSchema } from './contracts'

const text = z.string().min(1)
const utcTimestamp = z.iso
  .datetime({ offset: true })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/)
const nullableTimestamp = utcTimestamp.nullable()
const cleanText = (max: number, multiline = false) =>
  z
    .string()
    .refine(
      (value) =>
        Array.from(value).length >= 1 &&
        Array.from(value).length <= max &&
        !/^\p{White_Space}|\p{White_Space}$/u.test(value) &&
        !Array.from(value).some((char) => /\p{Cc}/u.test(char) && !(multiline && char === '\n')),
    )

export const dictionaryCodeSchema = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)
export const dictionaryDeletionSchema = z.strictObject({
  code: dictionaryCodeSchema,
  deleted: z.literal(true),
})
const dictionaryItemSchema = z.strictObject({
  value: cleanText(64),
  label: cleanText(80),
  enabled: z.boolean(),
  is_public: z.boolean(),
})
const uniqueValues = (items: { value: string }[]) =>
  new Set(items.map((item) => item.value)).size === items.length
export const dictionarySchema = z.strictObject({
  code: dictionaryCodeSchema,
  name: cleanText(80),
  enabled: z.boolean(),
  is_public: z.boolean(),
  items: z.array(dictionaryItemSchema).max(100).refine(uniqueValues),
})
export const publishedDictionarySchema = z.strictObject({
  code: dictionaryCodeSchema,
  name: cleanText(80),
  items: z
    .array(dictionaryItemSchema.pick({ value: true, label: true }))
    .max(100)
    .refine(uniqueValues),
})
export const dictionaryPageSchema = z.strictObject({
  items: z.array(dictionarySchema),
  pagination: paginationSchema,
})
export const dictionaryQuerySchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
  q: z
    .string()
    .refine(
      (value) =>
        value.trim() === value &&
        Array.from(value).length >= 1 &&
        Array.from(value).length <= 80 &&
        !/\p{Cc}/u.test(value),
    )
    .optional(),
  enabled: z.boolean().optional(),
  is_public: z.boolean().optional(),
})

const parameterText = z
  .string()
  .refine(
    (value) =>
      Array.from(value).length <= 120 &&
      !/^\p{White_Space}|\p{White_Space}$/u.test(value) &&
      !/\p{Cc}/u.test(value),
  )
const parameterLimit = z.number().int().min(1).max(10)
export const parameterKeySchema = z.enum([
  'workbench.welcome_message',
  'workbench.announcement_limit',
  'workbench.show_activity',
])
const parameterFlags = { overridable: z.boolean(), overridden: z.boolean() }
const parameterValue = z.union([parameterText, parameterLimit, z.boolean()])
export const parameterSchema = z.discriminatedUnion('key', [
  z.strictObject({
    key: z.literal('workbench.welcome_message'),
    value_type: z.literal('string'),
    value: parameterText,
    default_value: parameterText,
    ...parameterFlags,
  }),
  z.strictObject({
    key: z.literal('workbench.announcement_limit'),
    value_type: z.literal('integer'),
    value: parameterLimit,
    default_value: parameterLimit,
    ...parameterFlags,
  }),
  z.strictObject({
    key: z.literal('workbench.show_activity'),
    value_type: z.literal('boolean'),
    value: z.boolean(),
    default_value: z.boolean(),
    ...parameterFlags,
  }),
])
export const parameterPageSchema = z.strictObject({
  items: z.array(parameterSchema),
  pagination: paginationSchema,
})
export const platformParameterUpdateSchema = z.strictObject({
  value: parameterValue,
  overridable: z.boolean(),
})
export const organizationParameterUpdateSchema = z.strictObject({
  value: parameterValue.nullable(),
})

const announcementStatusSchema = z.enum(['draft', 'published', 'withdrawn', 'archived'])
const announcementScope = z.enum(['platform', 'organization'])
const announcementFields = {
  title: cleanText(120),
  body: cleanText(3000, true),
  audience: z.enum(['all', 'managers']),
  starts_at: nullableTimestamp,
  ends_at: nullableTimestamp,
}
function timestampOrder(value: string) {
  const [seconds, fraction = ''] = value.replace(/(?:Z|\+00:00)$/, '').split('.')
  return `${seconds}.${fraction.padEnd(6, '0')}`
}
export const announcementWriteSchema = z
  .strictObject(announcementFields)
  .refine(
    (value) =>
      !value.starts_at ||
      !value.ends_at ||
      timestampOrder(value.ends_at) > timestampOrder(value.starts_at),
  )
export const announcementStatusUpdateSchema = z.strictObject({ status: announcementStatusSchema })
export const announcementSchema = z.strictObject({
  id: text,
  scope: announcementScope,
  ...announcementFields,
  status: announcementStatusSchema,
  published_at: nullableTimestamp,
  updated_at: utcTimestamp,
})
const publishedAnnouncementSchema = z.strictObject({
  id: text,
  scope: announcementScope,
  title: announcementFields.title,
  body: announcementFields.body,
  published_at: utcTimestamp,
  starts_at: nullableTimestamp,
  ends_at: nullableTimestamp,
})
export const announcementPageSchema = z.strictObject({
  items: z.array(announcementSchema),
  pagination: paginationSchema,
})
export const publishedAnnouncementPageSchema = z.strictObject({
  items: z.array(publishedAnnouncementSchema),
  pagination: paginationSchema,
})

const count = z.number().int().nonnegative()
const counts = {
  dictionaries: count.optional(),
  parameters: count.optional(),
  announcements: count.optional(),
}
const activity = z.strictObject({
  id: text,
  action: z.enum([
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
    'parameter.reset',
    'announcement.create',
    'announcement.replace',
    'announcement.publish',
    'announcement.withdraw',
    'announcement.reopen',
    'announcement.archive',
    'member.roles.replace',
    'role.create',
    'role.replace',
    'role.disable',
    'role.enable',
    'department.create',
    'department.replace',
    'department.disable',
    'department.enable',
    'invitation.create',
  ]),
  result: z.enum(['success', 'failed']),
  target_type: z.enum([
    'account',
    'identity_source',
    'certificate',
    'trust_domain',
    'certificate_profile',
    'workload_identity',
    'dictionary',
    'parameter',
    'announcement',
    'member',
    'role',
    'department',
    'invitation',
  ]),
  target_id: text,
  occurred_at: utcTimestamp,
  operation_id: operationIdSchema,
})
const workbenchFields = {
  welcome_message: parameterText,
  announcement_limit: parameterLimit,
  show_activity: z.boolean(),
  announcements: z.array(publishedAnnouncementSchema).max(10),
  recent_activity: z.array(activity).max(5),
}
export const workbenchSchema = z
  .discriminatedUnion('scope', [
    z.strictObject({
      scope: z.literal('platform'),
      ...workbenchFields,
      counts: z.strictObject(counts),
    }),
    z.strictObject({
      scope: z.literal('organization'),
      organization_id: text,
      ...workbenchFields,
      counts: z.strictObject({ ...counts, members: count.optional() }),
    }),
  ])
  .refine(
    (value) =>
      value.announcements.length <= value.announcement_limit &&
      (value.show_activity || value.recent_activity.length === 0) &&
      value.recent_activity.every((item) => {
        const accountAction = [
          'account.enable',
          'account.disable',
          'account.profile.replace',
        ].includes(item.action)
        const sourceAction = [
          'identity_source.enable',
          'identity_source.disable',
          'identity_source.create',
          'identity_source.replace',
        ].includes(item.action)
        const certificateAction = ['certificate.revoke', 'certificate.renewal_recover'].includes(
          item.action,
        )
        const trustDomainAction = ['trust_domain.create', 'trust_domain.disable'].includes(
          item.action,
        )
        const profileAction = [
          'certificate_profile.create',
          'certificate_profile.activate',
        ].includes(item.action)
        const workloadAction = [
          'workload_identity.create',
          'workload_identity.disable',
          'workload_identity.revoke',
        ].includes(item.action)
        return (
          accountAction === (item.target_type === 'account') &&
          sourceAction === (item.target_type === 'identity_source') &&
          certificateAction === (item.target_type === 'certificate') &&
          trustDomainAction === (item.target_type === 'trust_domain') &&
          profileAction === (item.target_type === 'certificate_profile') &&
          workloadAction === (item.target_type === 'workload_identity') &&
          (!(
            accountAction ||
            sourceAction ||
            certificateAction ||
            trustDomainAction ||
            profileAction ||
            workloadAction
          ) ||
            value.scope === 'platform')
        )
      }),
  )
const platformAuditEventSchema = z.strictObject({
  id: z.string(),
  actor_id: z.string(),
  action: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  result: z.enum(['success', 'denied', 'failed']),
  occurred_at: z.iso.datetime({ offset: true }),
  request_id: z.string(),
  operation_id: operationIdSchema,
})
export const platformAuditPageSchema = z.strictObject({
  items: z.array(platformAuditEventSchema),
  pagination: paginationSchema,
})

export type Dictionary = z.infer<typeof dictionarySchema>
export type DictionaryQuery = z.infer<typeof dictionaryQuerySchema>
export type PublishedDictionary = z.infer<typeof publishedDictionarySchema>
export type Parameter = z.infer<typeof parameterSchema>
export type PlatformParameterUpdate = z.infer<typeof platformParameterUpdateSchema>
export type OrganizationParameterUpdate = z.infer<typeof organizationParameterUpdateSchema>
export type Announcement = z.infer<typeof announcementSchema>
export type AnnouncementWrite = z.infer<typeof announcementWriteSchema>
export type AnnouncementStatus = z.infer<typeof announcementStatusSchema>
export type AnnouncementStatusUpdate = z.infer<typeof announcementStatusUpdateSchema>
export type PublishedAnnouncement = z.infer<typeof publishedAnnouncementSchema>
export type Workbench = z.infer<typeof workbenchSchema>
export type PlatformAuditEvent = z.infer<typeof platformAuditEventSchema>
