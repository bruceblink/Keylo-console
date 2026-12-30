import { z } from 'zod'

export const oidcClientType = z.enum(['public', 'confidential'])
const scope = z.enum(['openid', 'profile', 'email'])
const scopes = z
  .array(scope)
  .min(1)
  .refine((values) => values.includes('openid') && new Set(values).size === values.length)

/** 回调地址必须与登记值完全一致。HTTP 仅允许标准回环 IP。 */
export function validOidcRedirect(value: string) {
  try {
    const url = new URL(value)
    const authority = /^http:\/\/([^/?#]*)/.exec(value)?.[1]
    const rawAuthority = /^[a-zA-Z]+:\/\/([^/?#]*)/.exec(value)?.[1]
    const host = url.hostname.replace(/\.$/, '')
    const validHost =
      host.startsWith('[') ||
      (host.length > 0 &&
        host.length <= 253 &&
        host
          .split('.')
          .every(
            (label) =>
              label.length <= 63 && /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label),
          ))
    return (
      new TextEncoder().encode(value).length <= 2048 &&
      !/[\p{Cc}\s\\?#]/u.test(value) &&
      Boolean(rawAuthority && !rawAuthority.includes('@')) &&
      validHost &&
      url.port !== '0' &&
      !url.username &&
      !url.password &&
      ((/^https:\/\//i.test(value) && url.protocol === 'https:' && Boolean(url.hostname)) ||
        (url.protocol === 'http:' &&
          Boolean(authority && /^(?:127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(authority))))
    )
  } catch {
    return false
  }
}

const redirects = z
  .array(z.string().refine(validOidcRedirect))
  .min(1)
  .max(10)
  .refine((values) => new Set(values).size === values.length)
export const oidcClientCreate = z.strictObject({
  client_id: z.string().regex(/^[a-zA-Z0-9._-]{3,128}$/),
  client_type: oidcClientType,
  redirect_uris: redirects,
  scopes,
})
export const oidcClientUpdate = z.strictObject({
  redirect_uris: redirects,
  scopes,
  active: z.boolean(),
})
export const applicationOidcClient = z.strictObject({
  id: z.string(),
  client_id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  client_type: oidcClientType,
  redirect_uris: z.array(z.string()),
  grant_types: z.array(z.string()),
  scopes: z.array(scope),
  active: z.boolean(),
  scope_kind: z.literal('organization'),
  organization_id: z.string(),
  application_id: z.string(),
})
export const applicationOidcRead = z.strictObject({ client: applicationOidcClient.nullable() })
export const applicationOidcWrite = z.strictObject({ client: applicationOidcClient })
export const applicationOidcSecret = applicationOidcWrite.extend({
  client_secret: z.string().min(1).optional(),
})
export type ApplicationOidcClient = z.infer<typeof applicationOidcClient>
export type OidcCreate = z.infer<typeof oidcClientCreate>
export type OidcUpdate = z.infer<typeof oidcClientUpdate>
