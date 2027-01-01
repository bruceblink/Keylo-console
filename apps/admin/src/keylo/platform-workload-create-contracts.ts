import { z } from 'zod'

import { paginationSchema } from './contracts'
import type { directoryPageSchema } from './directory-query'

const byteLength = (value: string) => new TextEncoder().encode(value).length

/** 只接收单张公开证书。证书内容和身份由服务端解析并验证。 */
export const publicLeafCertificateSchema = z
  .string()
  .refine((value) => byteLength(value) <= 32768)
  .transform((value) => value.trim())
  .refine((value) => {
    const match =
      /^-----BEGIN CERTIFICATE-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END CERTIFICATE-----$/.exec(
        value,
      )
    if (!match) {
      return false
    }
    const encoded = match[1]!.replace(/[\r\n]/g, '')
    return encoded.length > 0 && encoded.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  })

const principalId = z
  .string()
  .refine(
    (value) =>
      !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && byteLength(value) >= 1 && byteLength(value) <= 255,
  )
export const workloadDeviceNameSchema = z
  .string()
  .refine((value) => !/[\p{Cc}\uD800-\uDFFF]/u.test(value))
  .transform((value) => value.trim())
  .refine((value) => byteLength(value) >= 1 && byteLength(value) <= 255)

export const createPlatformWorkloadIdentitySchema = z.strictObject({
  certificate_pem: publicLeafCertificateSchema,
  principal: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('existing'), principal_id: principalId }),
    z.strictObject({ type: z.literal('new_device'), display_name: workloadDeviceNameSchema }),
  ]),
})
const platformWorkloadCandidateSchema = z.strictObject({
  principal_id: principalId,
  principal_type: z.enum(['device', 'service']),
  display_name: z.string(),
})
export const platformWorkloadCandidatePageSchema = z.strictObject({
  items: z.array(platformWorkloadCandidateSchema),
  pagination: paginationSchema,
})
export type CreatePlatformWorkloadIdentity = z.input<typeof createPlatformWorkloadIdentitySchema>
export type PlatformWorkloadCandidate = z.infer<typeof platformWorkloadCandidateSchema>
export type PlatformWorkloadCandidateParams = z.input<typeof directoryPageSchema>
