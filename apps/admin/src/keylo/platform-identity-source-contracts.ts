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

export const platformIdentitySourcePageSchema = z.strictObject({
  items: z.array(platformIdentitySourceSchema),
  pagination: paginationSchema,
})

export type PlatformIdentitySource = z.infer<typeof platformIdentitySourceSchema>
export type PlatformIdentitySourceStatus = z.infer<typeof platformIdentitySourceStatusSchema>
