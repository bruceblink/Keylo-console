import { m } from '@/paraglide/messages.js'

import type { PlatformIdentitySource } from './platform-identity-source-contracts'

export const identitySourceTypeLabels: Record<PlatformIdentitySource['source_type'], () => string> =
  {
    local_password: m.keylo_identity_sources_local_password,
    oauth2: m.keylo_identity_sources_oauth2,
    oidc_upstream: m.keylo_identity_sources_oidc_upstream,
    ldap: m.keylo_identity_sources_ldap,
  }
