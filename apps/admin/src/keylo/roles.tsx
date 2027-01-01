import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import type { Role, RoleStatus } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListPanel, ListPanelFooter } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { RoleCreateDialog } from './role-create-dialog'
import { RoleDetailDrawer } from './role-detail'
import { canEditOrganizationRole } from './role-display'
import { RoleEditDialog } from './role-edit-dialog'
import { RolePageHeader } from './role-page-header'
import { RolesList } from './roles-list'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function RolesPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_roles_page())
  const [page, setPage] = useState(1)
  const [roleId, setRoleId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [listEditId, setListEditId] = useState<string>()
  const [statusIntent, setStatusIntent] = useState<RoleStatus>()
  const trigger = useRef<HTMLButtonElement>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const session = useKeylo((state) => state.session)
  const organizationName =
    session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId
  const { can, handleError, refreshSession } = useOrgAccess()
  const mayCreate = can('organization.roles.read') && can('organization.roles.create')
  const mayEdit = canEditOrganizationRole(can)
  function created(id: string) {
    setCreating(false)
    setRoleId(id)
    trigger.current = createTrigger.current
  }
  const writer = useBusinessWrite({ type: 'organization', organizationId }, 'roles', created)
  function closeListEdit() {
    setListEditId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }
  function edited(id?: string) {
    if (listEditId) {
      closeListEdit()
      void refreshSession()
      return
    }
    setEditing(false)
    setStatusIntent(undefined)
    if (id) {
      setRoleId(id)
    }
    void refreshSession()
  }
  const editWriter = useBusinessWrite({ type: 'organization', organizationId }, 'role-edit', edited)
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
    <div className="flex min-w-0 flex-1 flex-col">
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
        {!roleId && <BusinessWriteNotice writer={editWriter} />}
        <RolesResults
          query={query}
          seconds={seconds}
          allowed={can('organization.roles.read')}
          organizationId={organizationId}
          mayEdit={mayEdit}
          editBlocked={editWriter.blocked}
          onPageChange={setPage}
          onOpen={(role, button) => {
            trigger.current = button
            setRoleId(role.id)
          }}
          onEdit={(role, button) => {
            trigger.current = button
            editWriter.clear()
            setListEditId(role.id)
          }}
        />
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
      {listEditId && mayEdit && (
        <RoleEditDialog
          organizationId={organizationId}
          roleId={listEditId}
          writer={editWriter}
          onEdited={edited}
          onClose={closeListEdit}
        />
      )}
      <RoleDetailDrawer
        organizationId={organizationId}
        roleId={roleId}
        editing={editing}
        statusIntent={statusIntent}
        editWriter={editWriter}
        onEdit={() => {
          editWriter.clear()
          setEditing(true)
        }}
        onCloseEdit={() => setEditing(false)}
        onStatus={setStatusIntent}
        onCloseStatus={() => setStatusIntent(undefined)}
        onEdited={edited}
        onRefreshList={() => void query.refetch()}
        onClose={() => {
          setEditing(false)
          setStatusIntent(undefined)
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

function RolesResults({
  query,
  seconds,
  allowed,
  organizationId,
  mayEdit,
  editBlocked,
  onPageChange,
  onOpen,
  onEdit,
}: {
  query: UseQueryResult<Awaited<ReturnType<typeof keyloClient.listOrganizationRoles>>>
  seconds: number
  allowed: boolean
  organizationId: string
  mayEdit: boolean
  editBlocked: boolean
  onPageChange: (page: number) => void
  onOpen: (role: Role, button: HTMLButtonElement) => void
  onEdit: (role: Role, button: HTMLButtonElement) => void
}) {
  return (
    <>
      {query.isPending && <PageLoading />}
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
      {query.data && allowed && (
        <>
          <RolesList
            roles={query.data.items}
            organizationId={organizationId}
            mayEdit={mayEdit}
            editBlocked={editBlocked}
            onOpen={onOpen}
            onEdit={onEdit}
          />
          {query.data.items.length > 0 && (
            <ListPanelFooter>
              <Pagination
                pagination={query.data.pagination}
                onPageChange={onPageChange}
                disabled={query.isFetching || Boolean(seconds)}
              />
            </ListPanelFooter>
          )}
        </>
      )}
    </>
  )
}
