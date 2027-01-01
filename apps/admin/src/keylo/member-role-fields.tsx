import { Checkbox } from '@/components/ui/checkbox'
import { m } from '@/paraglide/messages.js'

import type { MemberRoles, Role } from './contracts'
import { canToggleRole, roleChanges } from './member-role-logic'
import { roleLabel } from './org-ui'
import { RoleOrigin, roleName, RoleRestriction } from './role-display'

export function RoleChoices({
  current,
  selected,
  roles,
  editable,
  onToggle,
}: {
  current: MemberRoles
  selected: string[]
  roles: Role[]
  editable: boolean
  onToggle: (id: string) => void
}) {
  const visible = roles.filter(
    (role) => !current.protected_roles.some((item) => item.id === role.id),
  )
  const choices = editable ? visible : visible.filter((role) => current.role_ids.includes(role.id))
  return (
    <div className="grid min-w-0 gap-3">
      {choices.map((role) => (
        <div key={role.id} className="grid min-w-0 gap-1 rounded-lg border p-3">
          {editable ? (
            <label className="flex min-w-0 items-center gap-3 text-sm font-medium">
              <Checkbox
                checked={selected.includes(role.id)}
                disabled={!canToggleRole(current, selected, role)}
                aria-label={roleName(role)}
                onCheckedChange={() => onToggle(role.id)}
              />
              <span className="min-w-0 wrap-anywhere">{roleName(role)}</span>
            </label>
          ) : (
            <p className="font-medium wrap-anywhere">{roleName(role)}</p>
          )}
          <RoleOrigin role={role} />
          <RoleRestriction role={role} />
        </div>
      ))}
      {current.has_protected_roles && (
        <div className="bg-muted/50 grid min-w-0 gap-2 rounded-lg p-3 text-sm">
          <p>{m.keylo_member_protected()}</p>
          {current.protected_roles.map((role) => (
            <div key={role.id} className="grid gap-1">
              <span className="font-medium wrap-anywhere">{roleName(role)}</span>
              <RoleOrigin role={role} />
              <RoleRestriction role={role} />
            </div>
          ))}
        </div>
      )}
      {!choices.length && !current.has_protected_roles && (
        <p className="text-muted-foreground text-sm">{m.keylo_member_roles_none()}</p>
      )}
    </div>
  )
}

function ReviewRole({ id, roles }: { id: string; roles: Role[] }) {
  const role = roles.find((item) => item.id === id)
  return (
    <li className="min-w-0 wrap-anywhere">
      <span className="me-2">{role ? roleName(role) : roleLabel(id)}</span>
      {role && <RoleOrigin role={role} />}
    </li>
  )
}

export function RoleReview({
  current,
  selected,
  roles,
}: {
  current: MemberRoles
  selected: string[]
  roles: Role[]
}) {
  const changes = roleChanges(current, selected)
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      {!changes.granted.length && !changes.removed.length && <p>{m.keylo_member_no_changes()}</p>}
      {changes.granted.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-semibold">{m.keylo_member_grant()}</h3>
          <ul className="list-disc ps-5">
            {changes.granted.map((id) => (
              <ReviewRole key={id} id={id} roles={roles} />
            ))}
          </ul>
        </section>
      )}
      {changes.removed.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-semibold">{m.keylo_member_revoke()}</h3>
          <ul className="list-disc ps-5">
            {changes.removed.map((id) => (
              <ReviewRole key={id} id={id} roles={roles} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
