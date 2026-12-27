import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button, buttonVariants } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { Pencil, Power, RefreshCw, UsersRound } from 'lucide-react'
import { useRef, type RefObject } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import type { Role, RoleStatus } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { PageLink } from './navigation'
import { Can, useOrgAccess } from './org-access'
import {
  RoleOrigin,
  roleName,
  RolePermissions,
  RoleRestriction,
  RoleStatusBadge,
} from './role-display'
import { RoleEditDialog } from './role-edit-dialog'
import { RoleStatusDialog } from './role-status-dialog'
import { useKeylo } from './store'

function roleMembersPath(organization: string, role: string) {
  const query = new URLSearchParams({ organization_id: organization, role_id: role })
  return `/organization/members?${query}`
}

function RoleFacts({ role }: { role: Role }) {
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <dl className="grid gap-4 @sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_name()}</dt>
          <dd className="font-medium wrap-anywhere">{roleName(role)}</dd>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_origin()}</dt>
          <dd>
            <RoleOrigin role={role} />
          </dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_status()}</dt>
          <dd>
            <RoleStatusBadge role={role} />
          </dd>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_id()}</dt>
          <dd className="font-mono text-xs wrap-anywhere tabular-nums">{role.id}</dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_grantable()}</dt>
          <dd>{role.grantable ? m.keylo_role_allowed() : m.keylo_role_denied()}</dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_role_removable()}</dt>
          <dd>{role.removable ? m.keylo_role_allowed() : m.keylo_role_denied()}</dd>
        </div>
      </dl>
      <RoleRestriction role={role} />
      <div className="grid gap-2">
        <h3 className="font-medium">{m.keylo_role_visible_permissions()}</h3>
        {role.permissions.length ? (
          <RolePermissions role={role} all />
        ) : (
          <p className="text-muted-foreground">{m.keylo_role_no_visible_permissions()}</p>
        )}
      </div>
    </div>
  )
}

function RoleDetailActions({
  role,
  organizationId,
  membersAllowed,
  mayEdit,
  blocked,
  editTrigger,
  statusTrigger,
  onEdit,
  onStatus,
}: {
  role: Role
  organizationId: string
  membersAllowed: boolean
  mayEdit: boolean
  blocked: boolean
  editTrigger: RefObject<HTMLButtonElement | null>
  statusTrigger: RefObject<HTMLButtonElement | null>
  onEdit: () => void
  onStatus: (status: RoleStatus) => void
}) {
  const manageable =
    mayEdit &&
    role.owner_organization_id === organizationId &&
    ((role.status === 'active' && role.grantable && role.removable) ||
      (role.status === 'disabled' && role.restriction_reason === 'role_disabled'))
  return (
    <>
      {manageable && role.status === 'active' && (
        <Can permission="organization.roles.write">
          <Button
            ref={editTrigger}
            type="button"
            variant="outline"
            disabled={blocked}
            onClick={onEdit}
          >
            <Pencil aria-hidden="true" />
            {m.keylo_role_edit()}
          </Button>
        </Can>
      )}
      {manageable && (
        <Can permission="organization.roles.write">
          <Button
            ref={statusTrigger}
            type="button"
            variant="outline"
            disabled={blocked}
            onClick={() => onStatus(role.status === 'active' ? 'disabled' : 'active')}
          >
            <Power aria-hidden="true" />
            {role.status === 'active' ? m.keylo_role_disable() : m.keylo_role_enable()}
          </Button>
        </Can>
      )}
      {membersAllowed && (
        <PageLink
          className={buttonVariants({ variant: 'outline' })}
          href={roleMembersPath(organizationId, role.id)}
        >
          <UsersRound aria-hidden="true" />
          {m.keylo_role_view_members()}
        </PageLink>
      )}
    </>
  )
}

function RoleDetailFooter({
  unavailable,
  refreshing,
  onRefresh,
  onRefreshList,
  onClose,
}: {
  unavailable: boolean
  refreshing: boolean
  onRefresh: () => void
  onRefreshList: () => void
  onClose: () => void
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {unavailable ? (
        <Button
          variant="outline"
          onClick={() => {
            onRefreshList()
            onClose()
          }}
        >
          <RefreshCw aria-hidden="true" />
          {m.keylo_role_refresh_list()}
        </Button>
      ) : (
        <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
          <RefreshCw aria-hidden="true" />
          {m.keylo_role_refresh_detail()}
        </Button>
      )}
    </div>
  )
}

/** 仅按需读取当前组织可见的角色。关闭后释放详情缓存。 */
function useRoleDetail(organizationId: string, roleId?: string) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const allowed = can('organization.roles.read')
  const membersAllowed = can('organization.members.read') && can('organization.members.roles.read')
  const mayEdit =
    can('organization.roles.write') && membersAllowed && can('organization.members.roles.write')
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'role-detail', roleId, version],
    queryFn: roleId
      ? ({ signal }) =>
          readOrganization(
            () => keyloClient.getOrganizationRole(organizationId, roleId, signal),
            handleError,
          )
      : skipToken,
    enabled: allowed && Boolean(roleId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const unavailable = query.error instanceof KeyloError && query.error.status === 404
  return { query, seconds, unavailable, allowed, membersAllowed, mayEdit }
}

function RoleDetailDialogs({
  organizationId,
  roleId,
  editing,
  statusIntent,
  writer,
  editTrigger,
  statusTrigger,
  onCloseEdit,
  onCloseStatus,
  onEdited,
}: {
  organizationId: string
  roleId: string
  editing: boolean
  statusIntent?: RoleStatus
  writer: ReturnType<typeof useBusinessWrite>
  editTrigger: RefObject<HTMLButtonElement | null>
  statusTrigger: RefObject<HTMLButtonElement | null>
  onCloseEdit: () => void
  onCloseStatus: () => void
  onEdited: (id?: string) => void
}) {
  function finishEdit(id?: string) {
    onEdited(id)
    requestAnimationFrame(() => editTrigger.current?.focus())
  }
  function closeEdit() {
    onCloseEdit()
    requestAnimationFrame(() => editTrigger.current?.focus())
  }
  function closeStatus() {
    onCloseStatus()
    requestAnimationFrame(() => statusTrigger.current?.focus())
  }
  return (
    <>
      {editing && (
        <RoleEditDialog
          organizationId={organizationId}
          roleId={roleId}
          writer={writer}
          onEdited={finishEdit}
          onClose={closeEdit}
        />
      )}
      {statusIntent && (
        <RoleStatusDialog
          organizationId={organizationId}
          roleId={roleId}
          intent={statusIntent}
          writer={writer}
          onClose={closeStatus}
          onDone={() => {
            onEdited(roleId)
            closeStatus()
          }}
        />
      )}
    </>
  )
}

/** 仅按需读取当前组织可见的角色。关闭后释放详情缓存。 */
export function RoleDetailDrawer({
  organizationId,
  roleId,
  onClose,
  onRefreshList,
  editing,
  statusIntent,
  editWriter,
  onEdit,
  onCloseEdit,
  onStatus,
  onCloseStatus,
  onEdited,
}: {
  organizationId: string
  roleId?: string
  onClose: () => void
  onRefreshList: () => void
  editing: boolean
  statusIntent?: RoleStatus
  editWriter: ReturnType<typeof useBusinessWrite>
  onEdit: () => void
  onCloseEdit: () => void
  onStatus: (status: RoleStatus) => void
  onCloseStatus: () => void
  onEdited: (id?: string) => void
}) {
  const { query, seconds, unavailable, allowed, membersAllowed, mayEdit } = useRoleDetail(
    organizationId,
    roleId,
  )
  const editTrigger = useRef<HTMLButtonElement>(null)
  const statusTrigger = useRef<HTMLButtonElement>(null)
  async function refresh() {
    const result = await query.refetch()
    if (result.isSuccess) {
      onRefreshList()
    }
  }
  if (!roleId || !allowed) {
    return null
  }
  return (
    <DetailDrawerShell
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
      title={m.keylo_role_detail_title()}
      description={m.keylo_role_detail_description()}
      footer={
        <RoleDetailFooter
          unavailable={unavailable}
          refreshing={query.isFetching || Boolean(seconds)}
          onRefresh={() => void refresh()}
          onRefreshList={onRefreshList}
          onClose={onClose}
        />
      }
    >
      <div className="@container grid min-w-0 gap-4">
        {query.isPending ? (
          <p role="status">{m.keylo_loading()}</p>
        ) : unavailable ? (
          <p role="status">{m.keylo_role_detail_unavailable()}</p>
        ) : query.isError ? (
          <ErrorNotice error={query.error} seconds={seconds} />
        ) : (
          <>
            <RoleFacts role={query.data} />
            <RoleDetailActions
              role={query.data}
              organizationId={organizationId}
              membersAllowed={membersAllowed}
              mayEdit={mayEdit}
              blocked={editWriter.blocked}
              editTrigger={editTrigger}
              statusTrigger={statusTrigger}
              onEdit={onEdit}
              onStatus={(status) => {
                editWriter.clear()
                onStatus(status)
              }}
            />
          </>
        )}
        {!editing && !statusIntent && <BusinessWriteNotice writer={editWriter} />}
        {mayEdit && (
          <RoleDetailDialogs
            organizationId={organizationId}
            roleId={roleId}
            editing={editing}
            statusIntent={statusIntent}
            writer={editWriter}
            editTrigger={editTrigger}
            statusTrigger={statusTrigger}
            onCloseEdit={onCloseEdit}
            onCloseStatus={onCloseStatus}
            onEdited={onEdited}
          />
        )}
      </div>
    </DetailDrawerShell>
  )
}
