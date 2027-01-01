import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { m } from '@/paraglide/messages.js'
import { ChevronDown, Eye, Pencil } from 'lucide-react'
import { useRef } from 'react'

import type { Role } from './contracts'
import { ListBody, ListCell, ListHead, ListHeader, ListRow, ListTable } from './list-panel'
import {
  canManageRole,
  RoleOrigin,
  roleName,
  RolePermissions,
  RoleRestriction,
  RoleStatusBadge,
} from './role-display'

function RolePermissionMenu({
  role,
  mayEdit,
  editBlocked,
  onOpen,
  onEdit,
}: {
  role: Role
  mayEdit: boolean
  editBlocked: boolean
  onOpen: (role: Role, trigger: HTMLButtonElement) => void
  onEdit: (role: Role, trigger: HTMLButtonElement) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const pendingAction = useRef<typeof onOpen | undefined>(undefined)
  return (
    <DropdownMenu
      onOpenChangeComplete={(open) => {
        if (!open && pendingAction.current) {
          const action = pendingAction.current
          pendingAction.current = undefined
          requestAnimationFrame(() => {
            if (trigger.current) {
              action(role, trigger.current)
            }
          })
        }
      }}
    >
      <DropdownMenuTrigger
        ref={trigger}
        render={<Button variant="outline" size="sm" />}
        className="mt-2"
        aria-label={`${m.keylo_role_permission_menu()} ${roleName(role)}`}
      >
        {m.keylo_role_permission_menu()}
        <ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-max">
        <DropdownMenuItem onClick={() => (pendingAction.current = onOpen)}>
          <Eye aria-hidden="true" />
          {m.keylo_role_permission_view()}
        </DropdownMenuItem>
        {mayEdit && (
          <DropdownMenuItem disabled={editBlocked} onClick={() => (pendingAction.current = onEdit)}>
            <Pencil aria-hidden="true" />
            {m.keylo_role_permission_edit()}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function RolesList({
  roles,
  organizationId,
  mayEdit,
  editBlocked,
  onOpen,
  onEdit,
}: {
  roles: Role[]
  organizationId: string
  mayEdit: boolean
  editBlocked: boolean
  onOpen: (role: Role, trigger: HTMLButtonElement) => void
  onEdit: (role: Role, trigger: HTMLButtonElement) => void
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
              <div>
                <RolePermissionMenu
                  role={role}
                  mayEdit={role.status === 'active' && canManageRole(role, organizationId, mayEdit)}
                  editBlocked={editBlocked}
                  onOpen={onOpen}
                  onEdit={onEdit}
                />
              </div>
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
