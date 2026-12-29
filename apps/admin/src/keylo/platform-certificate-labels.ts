import { m } from '@/paraglide/messages.js'

import type { CertificateStatus } from './platform-certificate-contracts'

export const certificateStatusLabels: Record<CertificateStatus, () => string> = {
  issued: m.keylo_certificates_issued,
  revoked: m.keylo_certificates_revoked,
  expired: m.keylo_certificates_expired,
  superseded: m.keylo_certificates_superseded,
}
