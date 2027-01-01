import { z } from 'zod'

import { paginationSchema } from './contracts'

export const platformIdentitySourceSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  display_name: z.string(),
  source_type: z.enum(['local_password', 'oauth2', 'oidc_upstream', 'ldap']),
  active: z.boolean(),
})

export const platformIdentitySourceIdSchema = z
  .string()
  .min(1)
  .refine((value) => !/\p{Cc}/u.test(value))
export const platformIdentitySourceStatusSchema = z.strictObject({ active: z.boolean() })

const byteLength = (value: string) => new TextEncoder().encode(value).length
const plainText = (limit: number) =>
  z
    .string()
    .refine(
      (value) =>
        !/[\p{Cc}\uD800-\uDFFF]/u.test(value) &&
        byteLength(value) <= limit &&
        value.trim().length > 0,
    )
const displayName = plainText(200).transform((value) => value.trim())
const secret = plainText(4096).refine((value) => value !== '[REDACTED]')
const webUrl = (value: string) => {
  try {
    const url = new URL(value)
    return !url.username && !url.password && !url.search && !url.hash && url.protocol === 'https:'
  } catch {
    return false
  }
}
const trimmedText = (limit: number) => plainText(limit).refine((value) => value === value.trim())
const issuer = trimmedText(2048).refine(webUrl)
const redirectUri = trimmedText(2048).refine((value) => {
  try {
    const url = new URL(value)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return (
      (webUrl(value) ||
        (local &&
          url.protocol === 'http:' &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash)) &&
      url.pathname === '/v1/upstream/oidc/callback'
    )
  } catch {
    return false
  }
})

/** 安装公共地址已由服务端验证。无法读取时允许管理员手工填写回调。 */
export function platformIdentitySourceCallback(publicUrl?: string | null) {
  if (!publicUrl) {
    return undefined
  }
  try {
    const url = new URL(publicUrl)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    const transport = url.protocol === 'https:' || (local && url.protocol === 'http:')
    return transport &&
      publicUrl === publicUrl.trim() &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
      ? `${url.origin}/v1/upstream/oidc/callback`
      : undefined
  } catch {
    return undefined
  }
}

export const createPlatformIdentitySourceSchema = z.strictObject({
  name: plainText(128)
    .refine((value) => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(value.trim()))
    .transform((value) => value.trim().toLowerCase()),
  display_name: displayName,
  issuer,
  client_id: trimmedText(512),
  client_secret: secret,
  redirect_uri: redirectUri,
})
export const updatePlatformIdentitySourceSchema = z.strictObject({
  display_name: displayName,
  client_secret: secret.optional(),
})
const connection = z.strictObject({
  issuer: z.string(),
  client_id: z.string(),
  redirect_uri: z.string(),
  credential_configured: z.boolean(),
})
export const platformIdentitySourceDetailSchema = platformIdentitySourceSchema
  .extend({ connection: connection.nullable() })
  .refine((source) => source.source_type === 'oidc_upstream' || source.connection === null)
export type PlatformIdentitySourceDetail = z.infer<typeof platformIdentitySourceDetailSchema>
export type CreatePlatformIdentitySource = z.input<typeof createPlatformIdentitySourceSchema>
export type UpdatePlatformIdentitySource = z.input<typeof updatePlatformIdentitySourceSchema>

export const platformIdentitySourcePageSchema = z.strictObject({
  items: z.array(platformIdentitySourceSchema),
  pagination: paginationSchema,
})

export type PlatformIdentitySource = z.infer<typeof platformIdentitySourceSchema>
export type PlatformIdentitySourceStatus = z.infer<typeof platformIdentitySourceStatusSchema>
