import { m } from '@/paraglide/messages.js'

import type { Role } from './contracts'
import { permissionLabel } from './org-ui'

export function RoleRestriction({ role }: { role: Role }) {
  if (role.grantable && role.removable && !role.restriction_reason) {
    return null
  }
  let reason = m.keylo_member_restricted()
  switch (role.restriction_reason) {
    case 'role_not_managed':
      reason = m.keylo_role_not_managed()
      break
    case 'permission_denied':
      reason = m.keylo_role_permission_denied()
      break
    case 'delegation_scope':
      reason = m.keylo_role_delegation_scope()
      break
  }
  return <p className="text-muted-foreground text-sm wrap-anywhere">{reason}</p>
}

export function RolePermissions({ role, all = false }: { role: Role; all?: boolean }) {
  if (!role.permissions.length) {
    return <span className="text-muted-foreground text-sm">{m.keylo_role_no_permissions()}</span>
  }
  const badges = role.permissions.map((permission) => (
    <li
      key={permission}
      className="border-border bg-muted/50 text-muted-foreground rounded-full border px-2.5 py-0.5 text-xs wrap-anywhere"
    >
      {permissionLabel(permission)}
    </li>
  ))
  const remaining = badges.length - 6
  if (all) {
    return <ul className="flex flex-wrap gap-1.5">{badges}</ul>
  }
  return (
    <div className="grid gap-1.5">
      <ul className="flex flex-wrap gap-1.5">{badges.slice(0, 6)}</ul>
      {remaining > 0 && (
        <details>
          <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-xs">
            {m.nav_more()} (+{remaining})
          </summary>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">{badges.slice(6)}</ul>
        </details>
      )}
    </div>
  )
}
