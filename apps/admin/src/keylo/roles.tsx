import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListTable,
} from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { RoleDetailDrawer } from './role-detail'
import { RoleOrigin, roleName, RolePermissions, RoleRestriction } from './role-display'
import { usePageTitle } from './title'

export function RolesPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_roles_page())
  const [page, setPage] = useState(1)
  const [roleId, setRoleId] = useState<string>()
  const trigger = useRef<HTMLButtonElement>(null)
  const { can, handleError } = useOrgAccess()
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'roles', 'page', page],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.listOrganizationRoles(organizationId, { page, page_size: 20 }, signal),
        handleError,
      ),
    enabled: can('organization.roles.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <div className="min-w-0 md:flex md:flex-1 md:flex-col">
      <ListPanel fill>
        <ListPanelToolbar>
          <PageHeader
            compact
            title={m.keylo_roles_page()}
            description={m.keylo_roles_description()}
            actions={
              <Button
                variant="outline"
                disabled={query.isFetching || Boolean(seconds)}
                onClick={() => void query.refetch()}
              >
                <RefreshCw aria-hidden="true" />
                {m.keylo_data_refresh()}
              </Button>
            }
          />
        </ListPanelToolbar>
        {query.isPending && <p role="status">{m.keylo_loading()}</p>}
        {query.error && (
          <div className="grid justify-items-start gap-3">
            <ErrorNotice error={query.error} seconds={seconds} />
            <Button
              variant="outline"
              disabled={Boolean(seconds)}
              onClick={() => void query.refetch()}
            >
              {m.keylo_retry()}
            </Button>
          </div>
        )}
        {query.data &&
          (query.data.items.length ? (
            <>
              <ListTable label={m.keylo_roles_page()}>
                <ListHeader>
                  <ListRow>
                    <ListHead className="min-w-32">{m.keylo_role_name()}</ListHead>
                    <ListHead className="min-w-44">{m.keylo_role_permissions()}</ListHead>
                  </ListRow>
                </ListHeader>
                <ListBody>
                  {query.data.items.map((role) => (
                    <ListRow key={role.id}>
                      <ListCell className="min-w-32 font-medium wrap-anywhere whitespace-normal">
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                          aria-label={m.keylo_role_view_detail({ name: roleName(role) })}
                          onClick={(event) => {
                            trigger.current = event.currentTarget
                            setRoleId(role.id)
                          }}
                        >
                          {roleName(role)}
                        </Button>
                        <div>
                          <RoleOrigin role={role} />
                        </div>
                        <RoleRestriction role={role} />
                      </ListCell>
                      <ListCell className="whitespace-normal">
                        <RolePermissions role={role} />
                      </ListCell>
                    </ListRow>
                  ))}
                </ListBody>
              </ListTable>
              <ListPanelFooter>
                <Pagination
                  pagination={query.data.pagination}
                  onPageChange={setPage}
                  disabled={query.isFetching || Boolean(seconds)}
                />
              </ListPanelFooter>
            </>
          ) : (
            <p className="text-muted-foreground py-16 text-center text-sm">
              {m.keylo_roles_empty()}
            </p>
          ))}
      </ListPanel>
      <RoleDetailDrawer
        organizationId={organizationId}
        roleId={roleId}
        onRefreshList={() => void query.refetch()}
        onClose={() => {
          setRoleId(undefined)
          const button = trigger.current
          requestAnimationFrame(() => {
            if (button?.isConnected) {
              button.focus()
            }
          })
        }}
      />
    </div>
  )
}
