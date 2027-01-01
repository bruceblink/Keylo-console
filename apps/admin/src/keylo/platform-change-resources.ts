export type PlatformChangeResource =
  | 'accounts'
  | 'identity-sources'
  | 'identity-source-create'
  | 'identity-source-update'
  | 'certificate-revocation'
  | 'certificate-renewal-recovery'
  | 'trust-domain-disable'
  | 'trust-domain-create'
  | 'certificate-profile-create'
  | 'certificate-profile-activation'
  | 'workload-identity-status'
  | 'workload-identity-create'

export const platformChangeResources: Record<
  PlatformChangeResource,
  {
    permissionPrefix: string
    queryKeys: readonly string[]
    refreshOnInvalidTransition: boolean
    refreshSessionOnForbidden: boolean
  }
> = {
  accounts: {
    permissionPrefix: 'platform.accounts',
    queryKeys: ['accounts'],
    refreshOnInvalidTransition: false,
    refreshSessionOnForbidden: false,
  },
  'identity-sources': {
    permissionPrefix: 'platform.identity_sources',
    queryKeys: ['identity-sources', 'audit-events'],
    refreshOnInvalidTransition: false,
    refreshSessionOnForbidden: true,
  },
  'identity-source-create': {
    permissionPrefix: 'platform.identity_sources',
    queryKeys: ['identity-sources', 'audit-events'],
    refreshOnInvalidTransition: false,
    refreshSessionOnForbidden: true,
  },
  'identity-source-update': {
    permissionPrefix: 'platform.identity_sources',
    queryKeys: ['identity-sources', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'certificate-revocation': {
    permissionPrefix: 'platform.private_ca.certificates',
    queryKeys: ['certificates', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'certificate-renewal-recovery': {
    permissionPrefix: 'platform.private_ca.certificates',
    queryKeys: ['certificate-renewal-alerts', 'certificates', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'trust-domain-disable': {
    permissionPrefix: 'platform.private_ca.trust_domains',
    queryKeys: ['trust-domains', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'trust-domain-create': {
    permissionPrefix: 'platform.private_ca.trust_domains',
    queryKeys: ['trust-domains', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'certificate-profile-create': {
    permissionPrefix: 'platform.private_ca.profiles',
    queryKeys: ['certificate-profiles', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'certificate-profile-activation': {
    permissionPrefix: 'platform.private_ca.profiles',
    queryKeys: ['certificate-profiles', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'workload-identity-status': {
    permissionPrefix: 'platform.workload_identities',
    queryKeys: ['workload-identities', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
  'workload-identity-create': {
    permissionPrefix: 'platform.workload_identities',
    queryKeys: ['workload-identities', 'audit-events'],
    refreshOnInvalidTransition: true,
    refreshSessionOnForbidden: true,
  },
}

export function isPlatformChangeResource(resource: string): resource is PlatformChangeResource {
  return Object.hasOwn(platformChangeResources, resource)
}

export function refreshOnInvalidTransition(resource: string, code: string) {
  return (
    code === 'invalid_transition' &&
    isPlatformChangeResource(resource) &&
    platformChangeResources[resource].refreshOnInvalidTransition
  )
}
