import { m } from '@/paraglide/messages.js'
import { ChevronRight } from 'lucide-react'

import { type OrganizationPermission, type PlatformPermission } from './contracts'

type Permission = OrganizationPermission | PlatformPermission

const groupLabels = {
  members: m.keylo_members_page,
  roles: m.keylo_roles_page,
  departments: m.keylo_departments_page,
  applications: m.keylo_applications_page,
  announcements: m.keylo_announcements_page,
  dictionaries: m.keylo_dictionaries_page,
  files: m.keylo_permission_group_files,
  parameters: m.keylo_parameters_page,
  audit: m.keylo_audit_page,
  login_statistics: m.keylo_dashboard_login_title,
  accounts: m.keylo_platform_accounts_page,
  identity_sources: m.keylo_identity_sources_page,
  certificates: m.keylo_certificates_page,
  trust_domains: m.keylo_trust_domains_page,
  profiles: m.keylo_certificate_profiles_page,
  workload_identities: m.keylo_workload_identities_page,
  other: m.keylo_permission_group_other,
} as const

type GroupId = keyof typeof groupLabels

// Related operations share a group even when their API permission prefixes differ.
const resourceGroups: Record<string, GroupId> = {
  invitations: 'members',
  members: 'members',
  roles: 'roles',
  departments: 'departments',
  applications: 'applications',
  oidc_clients: 'applications',
  announcements: 'announcements',
  approvals: 'announcements',
  dictionaries: 'dictionaries',
  dictionary_job_statistics: 'dictionaries',
  dictionary_job_results: 'dictionaries',
  files: 'files',
  parameters: 'parameters',
  audit: 'audit',
  login_statistics: 'login_statistics',
  accounts: 'accounts',
  identity_sources: 'identity_sources',
  'private_ca.certificates': 'certificates',
  'private_ca.trust_domains': 'trust_domains',
  'private_ca.profiles': 'profiles',
  workload_identities: 'workload_identities',
}

export function groupAccountPermissions<T extends Permission>(permissions: readonly T[]) {
  const groups = new Map<string, { id: GroupId; scope: string; permissions: T[] }>()
  for (const permission of permissions) {
    const [scope, resource, nested] = permission.split('.')
    const resourceKey = resource === 'private_ca' ? `${resource}.${nested}` : resource
    const id = resourceGroups[resourceKey] ?? 'other'
    const key = `${scope}.${id}`
    const group = groups.get(key)
    if (group) {
      group.permissions.push(permission)
    } else {
      groups.set(key, { id, scope, permissions: [permission] })
    }
  }
  return [...groups.values()]
}

export function AccountPermissionGroups<T extends Permission>({
  permissions,
  label,
}: {
  permissions: readonly T[]
  label: (permission: T) => string
}) {
  return (
    <div className="divide-border divide-y rounded-lg border">
      {groupAccountPermissions(permissions).map((group) => (
        <details key={`${group.scope}.${group.id}`} className="group">
          <summary className="hover:bg-muted/60 focus-visible:outline-ring flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0 group-open:rotate-90"
            />
            <span className="min-w-0 font-medium wrap-anywhere">
              {group.id === 'audit' && group.scope === 'platform'
                ? m.keylo_platform_audit_page()
                : groupLabels[group.id]()}
            </span>
            <span className="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums">
              {m.keylo_permission_group_count({ count: group.permissions.length })}
            </span>
          </summary>
          <ul className="grid gap-1.5 px-3 ps-9 pt-1 pb-3 text-sm">
            {group.permissions.map((permission) => (
              <li key={permission} className="text-muted-foreground wrap-anywhere">
                {label(permission)}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
