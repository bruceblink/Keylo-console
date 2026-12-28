import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { m } from '@/paraglide/messages.js'

import type { OrganizationPermission } from './contracts'
import { ErrorNotice } from './feedback'
import { permissionLabel } from './org-ui'
import type { useRoleCreate } from './role-create-state'

export function RolePermissionField({
  form,
  disabled,
}: {
  form: ReturnType<typeof useRoleCreate>
  disabled: boolean
}) {
  if (form.query.isPending) {
    return <p role="status">{m.keylo_role_create_permission_loading()}</p>
  }
  if (form.query.error) {
    return (
      <div className="grid gap-2">
        <ErrorNotice error={form.query.error} seconds={form.seconds} />
        <Button
          type="button"
          variant="outline"
          disabled={Boolean(form.seconds)}
          onClick={() => void form.query.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  if (!form.catalog.length) {
    return <p role="status">{m.keylo_role_create_permissions_empty()}</p>
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-2">
      <h3 className="text-sm font-medium">{m.keylo_role_create_permissions()}</h3>
      {form.invalidPermissions && (
        <p id="role-create-permissions-error" className="text-destructive text-sm" role="alert">
          {m.keylo_role_create_permissions_required()}
        </p>
      )}
      <div className="relative max-h-[40dvh] min-h-20 min-w-0 overflow-y-auto p-1">
        <PermissionChoices
          permissions={form.catalog}
          selected={form.selected}
          invalid={form.invalidPermissions}
          disabled={disabled}
          onToggle={form.toggle}
        />
      </div>
    </section>
  )
}

function permissionGroup(permission: OrganizationPermission) {
  switch (permission.split('.')[1]) {
    case 'invitations':
      return m.keylo_insights_invitations()
    case 'members':
      return m.keylo_members_page()
    case 'roles':
      return m.keylo_roles_page()
    case 'audit':
      return m.keylo_audit_page()
    case 'dictionaries':
      return m.keylo_dictionaries_page()
    case 'parameters':
      return m.keylo_parameters_page()
    case 'announcements':
      return m.keylo_announcements_page()
    case 'files':
      return m.keylo_insights_files()
    case 'approvals':
      return m.keylo_approval_page()
    case 'login_statistics':
      return m.keylo_perm_login_statistics()
    case 'dictionary_job_statistics':
      return m.keylo_perm_dictionary_job_statistics()
    case 'dictionary_job_results':
      return m.keylo_insights_jobs()
    default:
      return m.keylo_role_create_permissions()
  }
}

export function PermissionChoices({
  permissions,
  selected,
  invalid,
  disabled,
  onToggle,
  idPrefix = 'role_create',
  errorId = 'role-create-permissions-error',
}: {
  permissions: OrganizationPermission[]
  selected: OrganizationPermission[]
  invalid: boolean
  disabled: boolean
  onToggle: (permission: OrganizationPermission) => void
  idPrefix?: string
  errorId?: string
}) {
  const groups = new Map<string, { permission: OrganizationPermission; index: number }[]>()
  permissions.forEach((permission, index) => {
    const title = permissionGroup(permission)
    groups.set(title, [...(groups.get(title) ?? []), { permission, index }])
  })
  return (
    <div className="grid min-w-0 gap-3">
      {Array.from(groups, ([title, items]) => (
        <fieldset key={title} className="grid min-w-0 gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{title}</legend>
          {items.map(({ permission, index }) => (
            <label key={permission} className="relative flex min-w-0 items-center gap-3 text-sm">
              <Checkbox
                id={`keylo-${idPrefix}_permission_${index}`}
                name="permissions"
                value={permission}
                checked={selected.includes(permission)}
                disabled={disabled}
                aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
                onCheckedChange={() => onToggle(permission)}
              />
              <span className="wrap-anywhere">{permissionLabel(permission)}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  )
}
