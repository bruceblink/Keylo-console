import { z } from 'zod'

import { pageParamsSchema, paginationSchema } from './contracts'

export const applicationStatusSchema = z.enum(['active', 'disabled', 'archived'])
export const applicationKindSchema = z.enum(['web', 'api', 'worker'])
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

// 写入限制按 UTF-8 字节计算。先拒绝控制字符，再去除首尾空白。
function applicationText(max: number) {
  return z.string().transform((value, context) => {
    const trimmed = value.trim()
    if (!trimmed || /\p{Cc}/u.test(value) || new TextEncoder().encode(trimmed).length > max) {
      context.addIssue({ code: 'custom', message: '文本无效' })
      return z.NEVER
    }
    return trimmed
  })
}

const applicationEmail = applicationText(254).refine((value) => {
  const parts = value.split('@')
  return (
    parts.length === 2 &&
    Boolean(parts[0]) &&
    Boolean(parts[1]) &&
    !parts[1]!.startsWith('.') &&
    !parts[1]!.endsWith('.') &&
    !/\s/u.test(value)
  )
})
const applicationUrl = applicationText(2048).refine((value) => {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      /^https:\/\//i.test(value) &&
      !/[?#\\]/.test(value) &&
      !/^https:\/\/[^/]*@/i.test(value)
    )
  } catch {
    return false
  }
})
export const applicationUpdateSchema = z.strictObject({
  name: applicationText(120),
  kind: applicationKindSchema,
  description: applicationText(2000).nullable(),
  contact_email: applicationEmail.nullable(),
  api_base_url: applicationUrl.nullable(),
})
export const applicationCreateSchema = applicationUpdateSchema.extend({
  slug: applicationText(64).refine((value) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)),
  description: applicationText(2000).nullable().optional(),
  contact_email: applicationEmail.nullable().optional(),
  api_base_url: applicationUrl.nullable().optional(),
})
export const applicationStatusUpdateSchema = z.strictObject({
  status: z.enum(['active', 'disabled']),
})
export const applicationDetailSchema = organizationApplicationSchema.extend({
  description: z.string().nullable(),
  contact_email: z.string().nullable(),
  api_base_url: z.string().nullable(),
})
export type ApplicationDetail = z.infer<typeof applicationDetailSchema>
export type ApplicationCreate = z.input<typeof applicationCreateSchema>
export type ApplicationUpdate = z.input<typeof applicationUpdateSchema>
export type ApplicationIntent = z.infer<typeof applicationStatusUpdateSchema>['status']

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
