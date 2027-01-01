import { z } from 'zod'

import { inputValue } from './business-client-support'
import { pageParamsSchema } from './contracts'

/** 查询词按 Unicode 字符计数，先拒绝控制字符，再去除两端空白。 */
export const directoryTextSchema = z
  .string()
  .refine((value) => !/[\p{Cc}]/u.test(value))
  .transform((value) => value.trim())
  .refine((value) => {
    const length = Array.from(value).length
    return length >= 1 && length <= 100
  })

export const directoryPageSchema = pageParamsSchema.extend({ q: directoryTextSchema.optional() })
export const directoryMemberSchema = directoryPageSchema.extend({
  status: z.enum(['active', 'disabled']).optional(),
})
export const directoryAnnouncementSchema = directoryPageSchema.extend({
  status: z.enum(['draft', 'published', 'withdrawn', 'archived']).optional(),
})

export type DirectoryPage = z.input<typeof directoryPageSchema>
export type DirectoryMember = z.input<typeof directoryMemberSchema>
export type DirectoryAnnouncement = z.input<typeof directoryAnnouncementSchema>
export type DirectoryStatus =
  | NonNullable<DirectoryMember['status']>
  | NonNullable<DirectoryAnnouncement['status']>

/** 只发送该接口允许的参数，避免把其他列表的筛选条件传给服务端。 */
export function directoryQuery(
  params: DirectoryMember | DirectoryAnnouncement,
  kind: 'page' | 'member' | 'announcement',
) {
  const values =
    kind === 'member'
      ? inputValue(directoryMemberSchema, params)
      : kind === 'announcement'
        ? inputValue(directoryAnnouncementSchema, params)
        : inputValue(directoryPageSchema, params)
  const query = new URLSearchParams()
  for (const key of ['q', 'status', 'page', 'page_size'] as const) {
    const value = key in values ? values[key as keyof typeof values] : undefined
    if (value !== undefined) {
      query.set(key, String(value))
    }
  }
  return query.size ? `?${query}` : ''
}
