import { z } from 'zod'

const unixSeconds = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

export const lifetimeSchema = z.object({
  server_time: unixSeconds,
  idle_expires_at: unixSeconds,
  absolute_expires_at: unixSeconds,
})
export type SessionLifetime = z.infer<typeof lifetimeSchema>

export const sessionPolicyInputSchema = z
  .strictObject({
    admin_idle_minutes: z.number().int().min(5).max(120),
    admin_absolute_minutes: z.number().int().min(15).max(1440),
    user_idle_minutes: z.number().int().min(5).max(120),
    user_absolute_minutes: z.number().int().min(15).max(1440),
  })
  .refine((value) => value.admin_idle_minutes <= value.admin_absolute_minutes, {
    path: ['admin_idle_minutes'],
  })
  .refine((value) => value.user_idle_minutes <= value.user_absolute_minutes, {
    path: ['user_idle_minutes'],
  })

export const sessionPolicySchema = z.object({
  admin_idle_minutes: z.number().int(),
  admin_absolute_minutes: z.number().int(),
  user_idle_minutes: z.number().int(),
  user_absolute_minutes: z.number().int(),
  version: z.number().int().nonnegative(),
})
export type SessionPolicy = z.infer<typeof sessionPolicySchema>
export type SessionPolicyInput = z.infer<typeof sessionPolicyInputSchema>
