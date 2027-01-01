import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { m } from '@/paraglide/messages.js'

import type { OrganizationPermission } from './contracts'
import { ErrorNotice } from './feedback'
import { permissionLabel } from './org-ui'
import type { useRoleCreate } from './role-create-state'
import { groupRolePermissions } from './role-permission-groups'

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
  const groups = groupRolePermissions(permissions)
  return (
    <div className="grid min-w-0 gap-3">
      {Array.from(groups, ([title, items]) => (
        <fieldset key={title} className="grid min-w-0 gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{title}</legend>
          {items.map((permission) => (
            <label key={permission} className="relative flex min-w-0 items-center gap-3 text-sm">
              <Checkbox
                id={`keylo-${idPrefix}_permission_${permissions.indexOf(permission)}`}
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
