import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button, buttonVariants } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw, UsersRound } from 'lucide-react'

import { KeyloError, keyloClient } from './client'
import type { Role } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { PageLink } from './navigation'
import { useOrgAccess } from './org-access'
import { RoleOrigin, roleName, RolePermissions, RoleRestriction } from './role-display'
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

/** 仅按需读取当前组织可见的角色。关闭后释放详情缓存。 */
export function RoleDetailDrawer({
  organizationId,
  roleId,
  onClose,
  onRefreshList,
}: {
  organizationId: string
  roleId?: string
  onClose: () => void
  onRefreshList: () => void
}) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const allowed = can('organization.roles.read')
  const membersAllowed = can('organization.members.read') && can('organization.members.roles.read')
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
            <Button
              variant="outline"
              disabled={query.isFetching || Boolean(seconds)}
              onClick={() => void refresh()}
            >
              <RefreshCw aria-hidden="true" />
              {m.keylo_role_refresh_detail()}
            </Button>
          )}
        </div>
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
            {membersAllowed && (
              <PageLink
                className={buttonVariants({ variant: 'outline' })}
                href={roleMembersPath(organizationId, roleId)}
              >
                <UsersRound aria-hidden="true" />
                {m.keylo_role_view_members()}
              </PageLink>
            )}
          </>
        )}
      </div>
    </DetailDrawerShell>
  )
}
