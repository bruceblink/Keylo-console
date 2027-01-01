import { m } from '@/paraglide/messages.js'

import type { OrganizationPermission, Role } from './contracts'
import { ListStatus } from './list-panel'
import { permissionLabel, roleLabel } from './org-ui'
import { groupRolePermissions } from './role-permission-groups'

export function roleName(role: Role) {
  return role.owner_organization_id === undefined ? roleLabel(role.name) : role.name
}

/** 角色详情和列表使用相同的当前组织管理条件。 */
export function canManageRole(role: Role, organizationId: string, mayEdit: boolean) {
  return (
    mayEdit &&
    role.owner_organization_id === organizationId &&
    ((role.status === 'active' && role.grantable && role.removable) ||
      (role.status === 'disabled' && role.restriction_reason === 'role_disabled'))
  )
}

export function canEditOrganizationRole(can: (permission: OrganizationPermission) => boolean) {
  return (
    can('organization.roles.read') &&
    can('organization.roles.write') &&
    can('organization.members.read') &&
    can('organization.members.roles.read') &&
    can('organization.members.roles.write')
  )
}

export function RoleOrigin({ role, compact = false }: { role: Role; compact?: boolean }) {
  const owned = role.owner_organization_id !== undefined
  return (
    <span className="border-border bg-muted/50 text-muted-foreground inline-block w-fit max-w-full rounded-full border px-2 py-0.5 text-xs wrap-anywhere">
      {compact && owned ? (
        <>
          <span className="hidden @max-[36rem]/list-panel:inline" aria-hidden="true">
            {m.keylo_compact_role_custom()}
          </span>
          <span className="@max-[36rem]/list-panel:sr-only">{m.keylo_role_owned()}</span>
        </>
      ) : owned ? (
        m.keylo_role_owned()
      ) : (
        m.keylo_role_shared()
      )}
    </span>
  )
}

export function RoleStatusBadge({ role }: { role: Role }) {
  return role.status === 'active' ? (
    <ListStatus tone="success">{m.keylo_role_status_active()}</ListStatus>
  ) : (
    <ListStatus>{m.keylo_role_status_disabled()}</ListStatus>
  )
}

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
    case 'role_disabled':
      reason = m.keylo_role_status_restricted()
      break
  }
  return <p className="text-muted-foreground text-sm wrap-anywhere">{reason}</p>
}

export function RolePermissions({ role, all = false }: { role: Role; all?: boolean }) {
  if (!role.permissions.length) {
    return <span className="text-muted-foreground text-sm">{m.keylo_role_no_permissions()}</span>
  }
  const groups = Array.from(groupRolePermissions(role.permissions))
  const details = (
    <div className="grid min-w-0 gap-3">
      {groups.map(([title, permissions]) => (
        <section key={title} className="grid min-w-0 gap-1">
          <h4 className="text-foreground text-sm font-medium">
            {title} · {m.keylo_permission_group_count({ count: permissions.length })}
          </h4>
          <ul className="text-muted-foreground grid gap-0.5 text-sm">
            {permissions.map((permission) => (
              <li key={permission} className="wrap-anywhere">
                {permissionLabel(permission)}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
  if (all) {
    return details
  }
  return (
    <div className="grid min-w-0 justify-items-center gap-1.5 text-center">
      <span className="text-foreground text-sm font-medium">
        {m.keylo_permission_group_count({ count: role.permissions.length })}
      </span>
      <p className="text-muted-foreground text-xs wrap-anywhere">
        {groups
          .slice(0, 3)
          .map(([title, permissions]) => `${title} (${permissions.length})`)
          .join(' · ')}
        {groups.length > 3 && ` · +${groups.length - 3}`}
      </p>
      <details className="w-full min-w-0">
        <summary className="text-muted-foreground hover:text-foreground mx-auto w-fit cursor-pointer text-xs">
          {m.keylo_role_permission_view()}
        </summary>
        <div className="mt-2 text-start">{details}</div>
      </details>
    </div>
  )
}
