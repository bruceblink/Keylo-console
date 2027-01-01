import { z } from 'zod'

const email = z
  .string()
  .min(3)
  .max(254)
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
const requestId = z.uuid()
const password = z
  .string()
  .min(1)
  .refine((value) => new TextEncoder().encode(value).length <= 72)
const code = z.string().regex(/^[0-9]{6}$/)

export const accountEmailSchema = z.strictObject({
  email: z.string().min(1),
  email_verified: z.boolean(),
  recovery_eligible: z.boolean(),
  available: z.boolean(),
  pending: z
    .strictObject({
      id: requestId,
      email,
      expires_at: z.iso.datetime({ offset: true }),
    })
    .nullable(),
})

export const accountEmailProofSchema = z.strictObject({ password, code: code.optional() })
export const accountEmailRequestSchema = accountEmailProofSchema.extend({ email })
export type AccountEmail = z.infer<typeof accountEmailSchema>
export type AccountEmailProof = z.infer<typeof accountEmailProofSchema>
export type AccountEmailRequest = z.infer<typeof accountEmailRequestSchema>

export function accountEmailId(value: string) {
  return requestId.parse(value)
}
