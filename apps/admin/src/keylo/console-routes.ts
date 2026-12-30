import { m } from '@/paraglide/messages.js'
import {
  BookOpen,
  Building2,
  AppWindow,
  ClipboardList,
  ClipboardCheck,
  FileText,
  IdCard,
  BadgeCheck,
  ListTodo,
  Megaphone,
  Settings2,
  Shield,
  ShieldCheck,
  Fingerprint,
  UserRound,
  UsersRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react'

import { getBusinessAccess, type BusinessAccessRule } from './business-access'
import { type Bootstrap, type Session } from './contracts'
import { getOrganizationAccess } from './org-access-policy'

export type ConsoleGroup = 'organization' | 'system' | 'approvals' | 'security' | 'platform'

type ConsoleRoute = BusinessAccessRule & {
  group: ConsoleGroup
  title: () => string
  icon: LucideIcon
  resources: boolean
}

export const consoleRoutes = {
  '/organization/applications': {
    group: 'organization',
    scope: 'organization',
    permission: 'organization.applications.read',
    title: m.keylo_applications_page,
    icon: AppWindow,
    resources: true,
  },
  '/organization/departments': {
    group: 'organization',
    scope: 'organization',
    permission: 'organization.departments.read',
    title: m.keylo_departments_page,
    icon: Building2,
    resources: false,
  },
  '/organization/members': {
    group: 'organization',
    scope: 'organization',
    permission: 'organization.members.read',
    title: m.keylo_members_page,
    icon: UsersRound,
    resources: false,
  },
  '/organization/roles': {
    group: 'organization',
    scope: 'organization',
    permission: 'organization.roles.read',
    title: m.keylo_roles_page,
    icon: Shield,
    resources: false,
  },
  '/organization/audit': {
    group: 'security',
    scope: 'organization',
    permission: 'organization.audit.read',
    title: m.keylo_audit_page,
    icon: ClipboardList,
    resources: false,
  },
  '/organization/dictionaries': {
    group: 'system',
    scope: 'organization',
    permission: 'organization.dictionaries.read',
    title: m.keylo_dictionaries_page,
    icon: BookOpen,
    resources: true,
  },
  '/organization/files': {
    group: 'system',
    scope: 'organization',
    permission: 'organization.files.read',
    title: m.keylo_transfer_files,
    icon: FileText,
    resources: true,
  },
  '/organization/dictionary-jobs': {
    group: 'system',
    scope: 'organization',
    permission: 'organization.dictionaries.export',
    title: m.keylo_transfer_jobs,
    icon: ListTodo,
    resources: true,
  },
  '/organization/approvals': {
    group: 'approvals',
    scope: 'organization',
    permission: 'organization.announcements.read',
    title: m.keylo_approval_page,
    icon: ClipboardCheck,
    resources: true,
  },
  '/organization/approval-workflow': {
    group: 'approvals',
    scope: 'organization',
    permission: 'organization.approvals.manage',
    title: m.keylo_approval_workflow_page,
    icon: Workflow,
    resources: true,
  },
  '/organization/parameters': {
    group: 'system',
    scope: 'organization',
    permission: 'organization.parameters.read',
    title: m.keylo_parameters_page,
    icon: Settings2,
    resources: true,
  },
  '/organization/announcements': {
    group: 'system',
    scope: 'organization',
    permission: 'organization.announcements.read',
    title: m.keylo_announcements_page,
    icon: Megaphone,
    resources: true,
  },
  '/platform/accounts': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.accounts.read',
    title: m.keylo_platform_accounts_page,
    icon: UserRound,
    resources: true,
  },
  '/platform/certificates': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.private_ca.certificates.read',
    title: m.keylo_certificates_page,
    icon: BadgeCheck,
    resources: true,
  },
  '/platform/trust-domains': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.private_ca.trust_domains.read',
    title: m.keylo_trust_domains_page,
    icon: ShieldCheck,
    resources: true,
  },
  '/platform/certificate-profiles': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.private_ca.profiles.read',
    title: m.keylo_certificate_profiles_page,
    icon: ShieldCheck,
    resources: true,
  },
  '/platform/identity-sources': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.identity_sources.read',
    title: m.keylo_identity_sources_page,
    icon: IdCard,
    resources: true,
  },
  '/platform/workload-identities': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.workload_identities.read',
    title: m.keylo_workload_identities_page,
    icon: Fingerprint,
    resources: true,
  },
  '/platform/dictionaries': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.dictionaries.read',
    title: m.keylo_dictionaries_page,
    icon: BookOpen,
    resources: true,
  },
  '/platform/parameters': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.parameters.read',
    title: m.keylo_parameters_page,
    icon: Settings2,
    resources: true,
  },
  '/platform/announcements': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.announcements.read',
    title: m.keylo_announcements_page,
    icon: Megaphone,
    resources: true,
  },
  '/platform/audit': {
    group: 'platform',
    scope: 'platform',
    permission: 'platform.audit.read',
    title: m.keylo_platform_audit_page,
    icon: ClipboardList,
    resources: true,
  },
} as const satisfies Record<string, ConsoleRoute>

export type ConsolePath = keyof typeof consoleRoutes

export function isConsolePath(path: string): path is ConsolePath {
  return Object.hasOwn(consoleRoutes, path)
}

export function getConsoleAccess(
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  path: ConsolePath,
) {
  const route = consoleRoutes[path]
  if (path === '/organization/dictionary-jobs') {
    const exported = getBusinessAccess(bootstrap, session, route)
    return exported === 'forbidden'
      ? getBusinessAccess(bootstrap, session, {
          scope: 'organization',
          permission: 'organization.dictionaries.import',
        })
      : exported
  }
  if (route.resources) {
    return getBusinessAccess(bootstrap, session, route)
  }
  return getOrganizationAccess(bootstrap, session, route.permission)
}
