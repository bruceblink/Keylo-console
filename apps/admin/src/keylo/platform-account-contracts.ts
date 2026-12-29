import { z } from 'zod'

import { paginationSchema, platformDirectoryParamsSchema } from './contracts'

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

export const platformAccountParamsSchema = platformDirectoryParamsSchema.extend({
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
