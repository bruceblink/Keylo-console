import { z } from 'zod'

import { paginationSchema } from './contracts'

const text = z.string().min(1)
const hasControl = (value: string) => /\p{Cc}/u.test(value)

export const platformAccountSchema = z.strictObject({
  id: text,
  name: text,
  user_class: z.enum(['internal_employee', 'external_customer']),
  status: z.enum(['active', 'disabled']),
})
export const platformAccountPageSchema = z.strictObject({
  items: z.array(platformAccountSchema),
  pagination: paginationSchema,
})

// 与 Rust 一致，先拒绝控制字符，再按 Unicode 字符数检查去空白后的搜索词。
const search = z.string().transform((value, context) => {
  const trimmed = value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const length = Array.from(trimmed).length
  if (hasControl(value) || length < 1 || length > 128) {
    context.addIssue({ code: 'custom', message: '搜索词无效' })
    return z.NEVER
  }
  return trimmed
})

export const platformAccountParamsSchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000),
  page_size: z.number().int().min(1).max(100),
  q: search.optional(),
  status: platformAccountSchema.shape.status.optional(),
  user_class: platformAccountSchema.shape.user_class.optional(),
})
export const platformAccountIdSchema = text.refine((value) => !hasControl(value))
export const platformAccountStatusUpdateSchema = z.strictObject({
  status: platformAccountSchema.shape.status,
})

export type PlatformAccount = z.infer<typeof platformAccountSchema>
export type PlatformAccountPage = z.infer<typeof platformAccountPageSchema>
export type PlatformAccountParams = z.infer<typeof platformAccountParamsSchema>
export type PlatformAccountStatusUpdate = z.infer<typeof platformAccountStatusUpdateSchema>
