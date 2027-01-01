import { Button, buttonVariants } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'

import { KeyloError, keyloClient } from './client'
import type { DirectoryMember } from './directory-query'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { PageLink } from './navigation'
import { useOrgAccess } from './org-access'
import { roleName } from './role-display'
import { useKeylo } from './store'

export function parseRoleFilter(search: string, organization: string): string | null | undefined {
  if (!search) {
    return undefined
  }
  const params = new URLSearchParams(search)
  if (!params.has('organization_id') && !params.has('role_id')) {
    return undefined
  }
  try {
    if (search.slice(1).includes('?')) {
      return null
    }
    decodeURIComponent(search)
  } catch {
    return null
  }
  const organizationId = params.get('organization_id')
  const role = params.get('role_id')
  if (
    [...params.keys()].length !== 2 ||
    params.getAll('organization_id').length !== 1 ||
    params.getAll('role_id').length !== 1 ||
    organizationId !== organization ||
    !role?.trim() ||
    role === '.' ||
    role === '..' ||
    /[/\\\p{Cc}]/u.test(role)
  ) {
    return null
  }
  return role
}

/** 过滤链接只接受当前组织和角色 ID，角色名称始终从服务读取。 */
export function useRoleMemberFilter(organization: string, search: string) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const role = parseRoleFilter(search, organization)
  const allowed =
    can('organization.roles.read') &&
    can('organization.members.read') &&
    can('organization.members.roles.read')
  const query = useQuery({
    queryKey: [...organizationKey(organization), 'role-filter', role, version],
    queryFn:
      role && allowed
        ? ({ signal }) =>
            readOrganization(
              () => keyloClient.getOrganizationRole(organization, role, signal),
              handleError,
            )
        : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return {
    role,
    allowed,
    query,
    seconds,
    ready: role === undefined || Boolean(role && allowed && query.isSuccess),
  }
}

/** 成员列表按当前组织和已验证的角色分页读取。 */
export function useMemberListQuery(
  organization: string,
  page: number,
  filter: ReturnType<typeof useRoleMemberFilter>,
  filters: DirectoryMember,
) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const role = filter.role
  return useQuery({
    queryKey: [
      ...organizationKey(organization),
      'members',
      ...(role ? ['role', role] : []),
      version,
      filters,
      page,
    ],
    queryFn: !filter.ready
      ? skipToken
      : ({ signal }) =>
          readOrganization(
            () =>
              role
                ? keyloClient.listOrganizationRoleMembers(
                    organization,
                    role,
                    { ...filters, page, page_size: 20 },
                    signal,
                  )
                : keyloClient.listOrganizationMembers(
                    organization,
                    { ...filters, page, page_size: 20 },
                    signal,
                  ),
            handleError,
          ),
    enabled: can('organization.members.read') && filter.ready,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

export function RoleMemberFilterNotice({
  filter,
}: {
  filter: ReturnType<typeof useRoleMemberFilter>
}) {
  const { role, allowed, query, seconds } = filter
  if (role === undefined) {
    return null
  }
  const missing = query.error instanceof KeyloError && query.error.status === 404
  return (
    <div className="border-border flex flex-wrap items-center gap-3 border-b px-4 py-3">
      {role === null || !allowed ? (
        <p role="alert" className="text-muted-foreground text-sm">
          {m.keylo_role_filter_invalid()}
        </p>
      ) : query.isPending ? (
        <p role="status">{m.keylo_loading()}</p>
      ) : missing ? (
        <>
          <p role="status">{m.keylo_role_detail_unavailable()}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden="true" />
            {m.keylo_role_refresh_detail()}
          </Button>
        </>
      ) : query.isError ? (
        <>
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden="true" />
            {m.keylo_role_refresh_detail()}
          </Button>
        </>
      ) : (
        <p className="text-sm font-medium wrap-anywhere">
          {m.keylo_role_filter_label({ name: roleName(query.data) })}
        </p>
      )}
      <PageLink className={buttonVariants({ variant: 'outline' })} href="/organization/members">
        {m.keylo_role_clear_filter()}
      </PageLink>
    </div>
  )
}
