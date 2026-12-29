import { m } from '@/paraglide/messages.js'

import type { TrustDomainStatus } from './platform-trust-domain-contracts'

export const trustDomainStatusLabels: Record<TrustDomainStatus, () => string> = {
  active: m.keylo_profile_enabled,
  disabled: m.keylo_member_disabled,
  retired: m.keylo_trust_domains_retired,
}
