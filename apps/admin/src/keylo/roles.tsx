import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import type { Role, RoleStatus } from './contracts'
import { DirectoryListFilter, memberStatusOptions } from './directory-list-filter'
import type { DirectoryMember } from './directory-query'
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

function useRoleDirectory(organizationId: string) {
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<DirectoryMember>({})
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'roles', 'page', version, filters, page],
    queryFn: ({ signal }) =>
      readOrganization(
        () =>
          keyloClient.listOrganizationRoles(
            organizationId,
            { ...filters, page, page_size: 20 },
            signal,
          ),
        handleError,
      ),
    enabled: can('organization.roles.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  function applyFilters(next: DirectoryMember) {
    setFilters(next)
    setPage(1)
  }
  return { query, setPage, filters, applyFilters }
}

export function RolesPage({ organizationId }: { organizationId: string }) {
  const version = useKeylo((state) => state.scopeVersion)
  return <RolesContent key={`${organizationId}:${version}`} organizationId={organizationId} />
}

/** 管理角色对话框及其触发按钮，关闭后恢复键盘焦点。 */
function useRoleActions(organizationId: string) {
  const [roleId, setRoleId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [listEditId, setListEditId] = useState<string>()
  const [statusIntent, setStatusIntent] = useState<RoleStatus>()
  const trigger = useRef<HTMLButtonElement>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const { refreshSession } = useOrgAccess()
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
  function closeDetail() {
    setEditing(false)
    setStatusIntent(undefined)
    setRoleId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }
  return {
    roleId,
    setRoleId,
    creating,
    setCreating,
    editing,
    setEditing,
    listEditId,
    setListEditId,
    statusIntent,
    setStatusIntent,
    trigger,
    createTrigger,
    writer,
    editWriter,
    created,
    edited,
    closeListEdit,
    closeDetail,
  }
}

function RolesContent({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_roles_page())
  const { query, setPage, filters, applyFilters } = useRoleDirectory(organizationId)
  const {
    roleId,
    setRoleId,
    creating,
    setCreating,
    editing,
    setEditing,
    listEditId,
    setListEditId,
    statusIntent,
    setStatusIntent,
    trigger,
    createTrigger,
    writer,
    editWriter,
    created,
    edited,
    closeListEdit,
    closeDetail,
  } = useRoleActions(organizationId)
  const session = useKeylo((state) => state.session)
  const organizationName =
    session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId
  const { can } = useOrgAccess()
  const mayCreate = can('organization.roles.read') && can('organization.roles.create')
  const mayEdit = canEditOrganizationRole(can)
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ListPanel
        fill
        header={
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
        }
      >
        {can('organization.roles.read') && (
          <DirectoryListFilter
            label={m.keylo_directory_role_search()}
            value={filters}
            options={memberStatusOptions()}
            onApply={applyFilters}
          />
        )}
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
      <RoleListDialogs
        organizationId={organizationId}
        organizationName={organizationName}
        creating={creating && mayCreate}
        writer={writer}
        onCreated={created}
        onCloseCreate={() => {
          setCreating(false)
          requestAnimationFrame(() => createTrigger.current?.focus())
        }}
        editId={mayEdit ? listEditId : undefined}
        editWriter={editWriter}
        onEdited={edited}
        onCloseEdit={closeListEdit}
      />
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
        onClose={closeDetail}
      />
    </div>
  )
}

function RoleListDialogs({
  organizationId,
  organizationName,
  creating,
  writer,
  onCreated,
  onCloseCreate,
  editId,
  editWriter,
  onEdited,
  onCloseEdit,
}: {
  organizationId: string
  organizationName: string
  creating: boolean
  writer: ReturnType<typeof useBusinessWrite>
  onCreated: (id: string) => void
  onCloseCreate: () => void
  editId?: string
  editWriter: ReturnType<typeof useBusinessWrite>
  onEdited: (id?: string) => void
  onCloseEdit: () => void
}) {
  return (
    <>
      {creating && (
        <RoleCreateDialog
          organizationId={organizationId}
          organizationName={organizationName}
          writer={writer}
          onCreated={onCreated}
          onClose={onCloseCreate}
        />
      )}
      {editId && (
        <RoleEditDialog
          organizationId={organizationId}
          roleId={editId}
          writer={editWriter}
          onEdited={onEdited}
          onClose={onCloseEdit}
        />
      )}
    </>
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
