import { z } from 'zod'

import { paginationSchema } from './contracts'

const timestamp = z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/)
const scope = z.enum(['platform', 'organization'])
const status = z.enum(['read', 'unread'])
const id = z
  .string()
  .min(1)
  .refine((value) => !/[\p{Cc}\p{Cs}/\\]/u.test(value))
const keyword = z
  .string()
  .refine(
    (value) =>
      Array.from(value).length >= 1 &&
      Array.from(value).length <= 100 &&
      value.trim() === value &&
      !/[\p{Cc}\p{Cs}]/u.test(value),
  )

export const inboxMessageSchema = z.strictObject({
  id,
  scope,
  title: z.string().min(1),
  published_at: timestamp,
  read_at: timestamp.nullable(),
  starred: z.boolean(),
})
export const inboxDetailSchema = inboxMessageSchema.extend({ body: z.string() })
export const inboxPageSchema = z.strictObject({
  items: z.array(inboxMessageSchema),
  pagination: paginationSchema,
  unread_count: z.number().int().nonnegative(),
})
export const inboxStateSchema = z.strictObject({ read: z.boolean(), starred: z.boolean() })
export const inboxResultSchema = z.strictObject({
  id,
  read_at: timestamp.nullable(),
  starred: z.boolean(),
})
export const inboxQuerySchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000),
  page_size: z.number().int().min(1).max(100),
  q: keyword.optional(),
  status: status.optional(),
  scope: scope.optional(),
  starred: z.boolean().optional(),
})

export type InboxMessage = z.infer<typeof inboxMessageSchema>
export type InboxQuery = z.infer<typeof inboxQuerySchema>
export type InboxState = z.infer<typeof inboxStateSchema>
