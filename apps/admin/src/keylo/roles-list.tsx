import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { m } from '@/paraglide/messages.js'
import { ChevronDown, Ellipsis, Eye, Pencil } from 'lucide-react'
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
        render={
          <Button
            variant="outline"
            size="sm"
            className="@max-[36rem]/list-panel:size-11 @max-[36rem]/list-panel:p-0"
          />
        }
        aria-label={`${m.keylo_role_permission_menu()} ${roleName(role)}`}
      >
        <span className="@max-[36rem]/list-panel:sr-only">{m.keylo_role_permission_menu()}</span>
        <ChevronDown aria-hidden="true" className="@max-[36rem]/list-panel:hidden" />
        <Ellipsis aria-hidden="true" className="hidden @max-[36rem]/list-panel:block" />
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
    <OrganizationDirectoryTable kind="roles">
      <ListTable label={m.keylo_roles_page()}>
        <ListHeader>
          <ListRow>
            <ListHead className="w-1/4 min-w-32">{m.keylo_role_name()}</ListHead>
            <ListHead className="w-px" aria-label={m.keylo_role_status()}>
              <span className="hidden @max-[36rem]/list-panel:inline">{m.roles_col_status()}</span>
              <span className="@max-[36rem]/list-panel:hidden">{m.keylo_role_status()}</span>
            </ListHead>
            <ListHead className="w-full min-w-44">{m.keylo_role_permissions()}</ListHead>
            <ListHead
              isAction
              className={
                mayEdit
                  ? '@min-[48rem]/list-panel:w-64 @min-[48rem]/list-panel:min-w-64'
                  : '@min-[48rem]/list-panel:w-56 @min-[48rem]/list-panel:min-w-52'
              }
            >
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
                  className="text-primary h-auto max-w-full justify-center px-0 text-center wrap-anywhere whitespace-normal hover:underline"
                  aria-label={m.keylo_role_view_detail({ name: roleName(role) })}
                  onClick={(event) => onOpen(role, event.currentTarget)}
                >
                  {roleName(role)}
                </Button>
                <div>
                  <RoleOrigin role={role} compact />
                </div>
                <RoleRestriction role={role} />
              </ListCell>
              <ListCell>
                <RoleStatusBadge role={role} />
              </ListCell>
              <ListCell className="whitespace-normal">
                <div className="@max-[36rem]/list-panel:hidden">
                  <RolePermissions role={role} />
                </div>
                {role.permissions.length ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-primary hidden min-h-11 max-w-full gap-0.5 px-1 text-center whitespace-normal underline decoration-dotted underline-offset-4 @max-[36rem]/list-panel:inline-flex"
                    aria-label={`${m.keylo_role_permission_view()} ${roleName(role)} · ${m.keylo_permission_group_count({ count: role.permissions.length })}`}
                    onClick={(event) => onOpen(role, event.currentTarget)}
                  >
                    {m.keylo_compact_permission_count({ count: role.permissions.length })}
                    <ChevronDown aria-hidden="true" className="size-3 shrink-0" />
                  </Button>
                ) : (
                  <span className="text-muted-foreground hidden text-sm @max-[36rem]/list-panel:inline">
                    {m.keylo_compact_permission_count({ count: 0 })}
                    <span className="sr-only">{m.keylo_role_no_permissions()}</span>
                  </span>
                )}
              </ListCell>
              <ListCell isAction>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {role.status === 'active' && canManageRole(role, organizationId, mayEdit) && (
                    <Can permission="organization.roles.write">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="@max-[36rem]/list-panel:hidden"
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
                  <p className="text-muted-foreground mt-1 text-center text-xs @max-[36rem]/list-panel:sr-only">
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
