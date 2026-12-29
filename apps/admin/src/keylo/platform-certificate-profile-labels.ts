import { m } from '@/paraglide/messages.js'

import type {
  PlatformCertificateProfile,
  CertificateProfileStatus,
} from './platform-certificate-profile-contracts'

export const certificateProfileStatusLabels: Record<CertificateProfileStatus, () => string> = {
  active: m.keylo_profile_enabled,
  draft: m.keylo_certificate_profiles_draft,
  revoked: m.keylo_certificates_revoked,
  retired: m.keylo_trust_domains_retired,
}

export const certificateProfileTypeLabels: Record<
  PlatformCertificateProfile['profile_type'],
  () => string
> = {
  server: m.keylo_certificate_profiles_server,
  client: m.keylo_certificate_profiles_client,
  machine: m.keylo_certificate_profiles_machine,
  intermediate: m.keylo_certificate_profiles_intermediate,
}
