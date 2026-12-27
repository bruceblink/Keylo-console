import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListPanel, ListPanelFooter } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { Pagination } from './org-ui'
import { RoleCreateDialog } from './role-create-dialog'
import { RoleDetailDrawer } from './role-detail'
import { RolePageHeader } from './role-page-header'
import { RolesList } from './roles-list'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function RolesPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_roles_page())
  const [page, setPage] = useState(1)
  const [roleId, setRoleId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const session = useKeylo((state) => state.session)
  const organizationName =
    session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId
  const { can, handleError } = useOrgAccess()
  const mayCreate = can('organization.roles.read') && can('organization.roles.create')
  function created(id: string) {
    setCreating(false)
    setRoleId(id)
    trigger.current = createTrigger.current
  }
  const writer = useBusinessWrite({ type: 'organization', organizationId }, 'roles', created)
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
        <RolePageHeader
          refreshing={query.isFetching || Boolean(seconds)}
          mayCreate={mayCreate}
          createBlocked={writer.blocked}
          createTrigger={createTrigger}
          onRefresh={() => void query.refetch()}
          onCreate={() => {
            writer.clear()
            setCreating(true)
          }}
        />
        {!creating && <BusinessWriteNotice writer={writer} />}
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
        {query.data && can('organization.roles.read') && (
          <>
            <RolesList
              roles={query.data.items}
              onOpen={(role, button) => {
                trigger.current = button
                setRoleId(role.id)
              }}
            />
            {query.data.items.length > 0 && (
              <ListPanelFooter>
                <Pagination
                  pagination={query.data.pagination}
                  onPageChange={setPage}
                  disabled={query.isFetching || Boolean(seconds)}
                />
              </ListPanelFooter>
            )}
          </>
        )}
      </ListPanel>
      {creating && mayCreate && (
        <RoleCreateDialog
          organizationId={organizationId}
          organizationName={organizationName}
          writer={writer}
          onCreated={created}
          onClose={() => {
            setCreating(false)
            requestAnimationFrame(() => createTrigger.current?.focus())
          }}
        />
      )}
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
