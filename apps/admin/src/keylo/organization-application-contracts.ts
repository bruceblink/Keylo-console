import { z } from 'zod'

import { pageParamsSchema, paginationSchema } from './contracts'

export const applicationStatusSchema = z.enum(['active', 'disabled', 'archived'])
const applicationKindSchema = z.enum(['web', 'api', 'worker'])
const organizationApplicationSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
  kind: applicationKindSchema,
  status: applicationStatusSchema,
})
export const organizationApplicationPageSchema = z.strictObject({
  items: z.array(organizationApplicationSchema),
  pagination: paginationSchema,
})

// 先检查控制字符，再按 Unicode 字符数验证去除首尾空白的搜索词。
export const applicationSearchSchema = z.string().transform((value, context) => {
  const trimmed = value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const length = Array.from(trimmed).length
  if (/\p{Cc}/u.test(value) || length < 1 || length > 100) {
    context.addIssue({ code: 'custom', message: '搜索词无效' })
    return z.NEVER
  }
  return trimmed
})
export const applicationParamsSchema = pageParamsSchema.extend({
  q: applicationSearchSchema.optional(),
  status: applicationStatusSchema.optional(),
})

export type Application = z.infer<typeof organizationApplicationSchema>
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>
export type ApplicationKind = z.infer<typeof applicationKindSchema>
export type ApplicationParams = z.input<typeof applicationParamsSchema>
