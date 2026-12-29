import { m } from '@/paraglide/messages.js'

import type {
  PlatformWorkloadIdentity,
  WorkloadIdentityStatus,
} from './platform-workload-identity-contracts'

export const workloadIdentityStatusLabels: Record<WorkloadIdentityStatus, () => string> = {
  active: m.keylo_profile_enabled,
  revoked: m.keylo_certificates_revoked,
  disabled: m.keylo_platform_accounts_disabled,
}
export const workloadPrincipalTypeLabels: Record<
  PlatformWorkloadIdentity['principal_type'],
  () => string
> = {
  device: m.keylo_workload_identities_device,
  service: m.keylo_workload_identities_service,
}
