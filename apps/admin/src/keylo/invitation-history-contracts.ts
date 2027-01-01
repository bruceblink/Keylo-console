import { z } from 'zod'

import { invitationRecipientSchema, pageParamsSchema, paginationSchema } from './contracts'

export const invitationHistoryStatusSchema = z.enum([
  'pending',
  'sent',
  'accepted',
  'invalidated',
  'expired',
  'failed',
])

// 搜索词按 UTF-8 字节计数，保留用户输入的字面内容。
const recipientQuery = z
  .string()
  .refine(
    (value) =>
      value.length > 0 && !/\p{Cc}/u.test(value) && new TextEncoder().encode(value).length <= 254,
  )

export const invitationHistoryParamsSchema = pageParamsSchema.extend({
  q: recipientQuery.optional(),
  status: invitationHistoryStatusSchema.optional(),
})

export const invitationHistoryPageSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.string().min(1),
      recipient: invitationRecipientSchema,
      status: invitationHistoryStatusSchema,
      created_at: z.iso.datetime({ offset: true }),
      expires_at: z.iso.datetime({ offset: true }),
    }),
  ),
  pagination: paginationSchema,
})

export type InvitationHistoryStatus = z.infer<typeof invitationHistoryStatusSchema>
export type InvitationHistoryParams = z.input<typeof invitationHistoryParamsSchema>
export type InvitationHistoryItem = z.infer<typeof invitationHistoryPageSchema>['items'][number]

/** 仅未接受且不在发送中的邀请允许重新发起。 */
export function canReinvite(status: InvitationHistoryStatus) {
  return status !== 'accepted' && status !== 'pending'
}
