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
import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListHead,
  ListHeader,
  ListRow,
  ListTable,
} from './list-panel'
import { Can } from './org-access'
import { OrganizationDirectoryTable } from './organization-directory-table'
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
    return <ListEmptyState>{m.keylo_roles_empty()}</ListEmptyState>
  }
  return (
    <OrganizationDirectoryTable>
      <ListTable label={m.keylo_roles_page()}>
        <ListHeader>
          <ListRow>
            <ListHead className="w-1/4 min-w-32">{m.keylo_role_name()}</ListHead>
            <ListHead className="w-px">{m.keylo_role_status()}</ListHead>
            <ListHead className="w-full min-w-44">{m.keylo_role_permissions()}</ListHead>
            <ListHead isAction className={mayEdit ? '@min-[64rem]/list-panel:min-w-56' : undefined}>
              {m.keylo_member_actions()}
            </ListHead>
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
                <span className="organization-directory-field-label">
                  {m.keylo_role_permissions()}
                </span>
                <RolePermissions role={role} />
              </ListCell>
              <ListCell isAction>
                <span className="organization-directory-field-label">
                  {m.keylo_member_actions()}
                </span>
                <div className="flex flex-wrap items-center justify-center gap-2 @max-sm/list-panel:justify-start">
                  {role.status === 'active' && canManageRole(role, organizationId, mayEdit) && (
                    <Can permission="organization.roles.write">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={editBlocked}
                        onClick={(event) => onEdit(role, event.currentTarget)}
                      >
                        <Pencil aria-hidden="true" />
                        {m.keylo_role_permission_edit()}
                      </Button>
                    </Can>
                  )}
                  <RolePermissionMenu
                    role={role}
                    mayEdit={
                      role.status === 'active' && canManageRole(role, organizationId, mayEdit)
                    }
                    editBlocked={editBlocked}
                    onOpen={onOpen}
                    onEdit={onEdit}
                  />
                </div>
                {role.owner_organization_id === undefined && (
                  <p className="text-muted-foreground mt-1 text-xs @max-sm/list-panel:text-start">
                    {m.keylo_role_shared_scope()}
                  </p>
                )}
              </ListCell>
            </ListRow>
          ))}
        </ListBody>
      </ListTable>
    </OrganizationDirectoryTable>
  )
}
