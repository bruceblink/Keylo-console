import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { type ReactNode } from 'react'

import type { OrganizationPermission } from './contracts'

const permissionLabels: Record<OrganizationPermission, () => string> = {
  'organization.invitations.create': m.keylo_perm_invite,
  'organization.approvals.manage': m.keylo_perm_approvals_manage,
  'organization.approvals.review': m.keylo_perm_approvals_review,
  'organization.applications.read': m.keylo_perm_applications_read,
  'organization.applications.write': m.keylo_perm_applications_write,
  'organization.oidc_clients.read': m.keylo_perm_oidc_read,
  'organization.oidc_clients.write': m.keylo_perm_oidc_write,
  'organization.members.read': m.keylo_perm_members,
  'organization.departments.read': m.keylo_perm_departments_read,
  'organization.departments.write': m.keylo_perm_departments_write,
  'organization.roles.read': m.keylo_perm_roles,
  'organization.roles.create': m.keylo_perm_create_roles,
  'organization.roles.write': m.keylo_perm_edit_roles,
  'organization.members.roles.read': m.keylo_perm_read_roles,
  'organization.members.roles.write': m.keylo_perm_write_roles,
  'organization.audit.read': m.keylo_perm_audit,
  'organization.dictionary_job_statistics.read': m.keylo_perm_dictionary_job_statistics,
  'organization.dictionary_job_results.delete': m.keylo_perm_dictionary_job_results_delete,
  'organization.login_statistics.read': m.keylo_perm_login_statistics,
  'organization.announcements.read': m.keylo_perm_announcements_read,
  'organization.announcements.write': m.keylo_perm_announcements_write,
  'organization.announcements.publish': m.keylo_perm_announcements_publish,
  'organization.dictionaries.read': m.keylo_perm_dictionaries_read,
  'organization.dictionaries.delete': m.keylo_perm_dictionaries_delete,
  'organization.dictionaries.write': m.keylo_perm_dictionaries_write,
  'organization.dictionaries.export': m.keylo_perm_dictionaries_export,
  'organization.dictionaries.import': m.keylo_perm_dictionaries_import,
  'organization.files.read': m.keylo_perm_files_read,
  'organization.files.write': m.keylo_perm_files_write,
  'organization.files.download': m.keylo_perm_files_download,
  'organization.files.delete': m.keylo_perm_files_delete,
  'organization.parameters.read': m.keylo_perm_parameters_read,
  'organization.parameters.write': m.keylo_perm_parameters_write,
}

export function permissionLabel(permission: OrganizationPermission): string {
  return permissionLabels[permission]()
}

export function roleLabel(name: string): string {
  switch (name) {
    case 'organization_admin':
    case 'keylo-console-org-admin':
      return m.keylo_role_admin()
    case 'organization_member':
    case 'keylo-console-org-member':
      return m.keylo_role_member()
    default:
      return name
  }
}

export function PageHeader({
  title,
  description,
  actions,
  compact = false,
}: {
  title: string
  description: string
  actions?: ReactNode
  compact?: boolean
}) {
  return (
    <header className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="grid min-w-0 gap-1">
        <h1
          tabIndex={-1}
          className={cn(
            'text-foreground focus-visible:outline-muted-foreground w-fit max-w-full font-semibold tracking-tight wrap-anywhere outline-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-solid',
            compact ? 'text-xl leading-7 sm:text-2xl' : 'text-xl sm:text-2xl',
          )}
        >
          {title}
        </h1>
        <p className="content-indent text-muted-foreground text-sm leading-relaxed wrap-anywhere">
          {description}
        </p>
      </div>
      {actions && (
        <div className="content-indent flex min-w-0 flex-wrap items-center gap-2 [&_button]:min-h-9 pointer-coarse:[&_button]:min-h-11">
          {actions}
        </div>
      )}
    </header>
  )
}

export function Pagination({
  pagination,
  onPageChange,
  disabled = false,
}: {
  pagination: { page: number; page_size: number; total: number; total_pages: number }
  onPageChange: (page: number) => void
  disabled?: boolean
}) {
  const { page, total_pages: totalPages } = pagination
  return (
    <nav
      aria-label={m.ui_pagination()}
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <span className="text-muted-foreground text-xs font-medium tabular-nums sm:text-sm">
        {m.list_pagination_page_position({ page, totalPages: Math.max(1, totalPages) })}
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 pointer-coarse:size-11"
          aria-label={m.ui_pagination_previous()}
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9 pointer-coarse:size-11"
          aria-label={m.ui_pagination_next()}
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
