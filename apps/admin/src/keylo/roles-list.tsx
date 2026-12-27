import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

import type { Role } from './contracts'
import { ListBody, ListCell, ListHead, ListHeader, ListRow, ListTable } from './list-panel'
import {
  RoleOrigin,
  roleName,
  RolePermissions,
  RoleRestriction,
  RoleStatusBadge,
} from './role-display'

export function RolesList({
  roles,
  onOpen,
}: {
  roles: Role[]
  onOpen: (role: Role, trigger: HTMLButtonElement) => void
}) {
  if (!roles.length) {
    return (
      <p className="text-muted-foreground py-16 text-center text-sm">{m.keylo_roles_empty()}</p>
    )
  }
  return (
    <ListTable label={m.keylo_roles_page()}>
      <ListHeader>
        <ListRow>
          <ListHead className="min-w-32">{m.keylo_role_name()}</ListHead>
          <ListHead>{m.keylo_role_status()}</ListHead>
          <ListHead className="min-w-44">{m.keylo_role_permissions()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {roles.map((role) => (
          <ListRow key={role.id}>
            <ListCell className="min-w-32 font-medium wrap-anywhere whitespace-normal">
              <Button
                type="button"
                variant="ghost"
                className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                aria-label={m.keylo_role_view_detail({ name: roleName(role) })}
                onClick={(event) => onOpen(role, event.currentTarget)}
              >
                {roleName(role)}
              </Button>
              <div>
                <RoleOrigin role={role} />
              </div>
              <RoleRestriction role={role} />
            </ListCell>
            <ListCell>
              <RoleStatusBadge role={role} />
            </ListCell>
            <ListCell className="whitespace-normal">
              <RolePermissions role={role} />
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}
