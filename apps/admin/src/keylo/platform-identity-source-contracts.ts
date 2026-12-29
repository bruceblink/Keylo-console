import { z } from 'zod'

import { paginationSchema } from './contracts'

const platformIdentitySourceSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  display_name: z.string(),
  source_type: z.enum(['local_password', 'oauth2', 'oidc_upstream', 'ldap']),
  active: z.boolean(),
})

export const platformIdentitySourcePageSchema = z.strictObject({
  items: z.array(platformIdentitySourceSchema),
  pagination: paginationSchema,
})

export type PlatformIdentitySource = z.infer<typeof platformIdentitySourceSchema>
