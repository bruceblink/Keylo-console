import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useDeferredValue, useRef, useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { type Department, type DepartmentStatus } from './department-contracts'
import { DepartmentDetail } from './department-detail'
import {
  DepartmentEditDialog,
  DepartmentStatusDialog,
  type DepartmentVersion,
} from './department-dialog'
import { DepartmentsList } from './departments-list'
import { DepartmentsFilters, DepartmentsHeader } from './departments-toolbar'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListPanel, ListPanelFooter } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { usePageTitle } from './title'

type DialogState =
  | { kind: 'create'; parent?: Department }
  | { kind: 'edit'; version: DepartmentVersion }
  | { kind: 'status'; version: DepartmentVersion; intent: DepartmentStatus }

function useDepartmentsPage(organizationId: string) {
  const { can, handleError } = useOrgAccess()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const q = useDeferredValue(search.trim())
  const [status, setStatus] = useState<DepartmentStatus | ''>('')
  const [parent, setParent] = useState<Department>()
  const [selected, setSelected] = useState<string>()
  const [dialog, setDialog] = useState<DialogState>()
  const [navigationError, setNavigationError] = useState<unknown>()
  const trigger = useRef<HTMLButtonElement>(null)
  const writer = useBusinessWrite({ type: 'organization', organizationId }, 'departments', (id) => {
    setDialog(undefined)
    if (id) {
      setSelected(id)
    }
  })
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'departments', page, q, status, parent?.id],
    queryFn: ({ signal }) =>
      readOrganization(
        () =>
          keyloClient.listOrganizationDepartments(
            organizationId,
            {
              page,
              page_size: 20,
              ...(q ? { q } : {}),
              ...(status ? { status } : {}),
              ...(parent ? { parent_id: parent.id } : {}),
            },
            signal,
          ),
        handleError,
      ),
    enabled: can('organization.departments.read'),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const allowed = can('organization.departments.read') && !query.error
  function navigateParent(next?: Department) {
    setParent(next)
    setSelected(undefined)
    setPage(1)
    setSearch('')
    setStatus('')
    setNavigationError(undefined)
  }
  async function back() {
    if (!parent?.parent_id) {
      navigateParent()
      return
    }
    try {
      const result = await readOrganization(
        () => keyloClient.getOrganizationDepartment(organizationId, parent.parent_id!),
        handleError,
      )
      navigateParent(result.data)
    } catch (error) {
      setNavigationError(error)
    }
  }
  function closeDetail() {
    setSelected(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }
  function done(id?: string) {
    setDialog(undefined)
    if (id) {
      setSelected(id)
    }
  }
  function open(next: DialogState) {
    writer.clear()
    setDialog(next)
  }
  return {
    can,
    page,
    setPage,
    search,
    setSearch,
    status,
    setStatus,
    parent,
    selected,
    setSelected,
    dialog,
    setDialog,
    navigationError,
    trigger,
    writer,
    query,
    seconds,
    allowed,
    navigateParent,
    back,
    closeDetail,
    done,
    open,
  }
}

function DepartmentDialogs({
  organizationId,
  model,
  writable,
}: {
  organizationId: string
  model: ReturnType<typeof useDepartmentsPage>
  writable: boolean
}) {
  const { dialog, setDialog, writer, done } = model
  if (!dialog || !writable) {
    return null
  }
  return dialog.kind === 'status' ? (
    <DepartmentStatusDialog
      organizationId={organizationId}
      initial={dialog.version}
      intent={dialog.intent}
      writer={writer}
      onClose={() => setDialog(undefined)}
      onDone={done}
    />
  ) : (
    <DepartmentEditDialog
      organizationId={organizationId}
      initial={dialog.kind === 'edit' ? dialog.version : undefined}
      parent={dialog.kind === 'create' ? dialog.parent : undefined}
      writer={writer}
      onClose={() => setDialog(undefined)}
      onDone={done}
    />
  )
}

export function DepartmentsPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_departments_page())
  const model = useDepartmentsPage(organizationId)
  const {
    can,
    setPage,
    search,
    setSearch,
    status,
    setStatus,
    parent,
    selected,
    setSelected,
    dialog,
    navigationError,
    trigger,
    writer,
    query,
    seconds,
    allowed,
    navigateParent,
    back,
    closeDetail,
    open,
  } = model
  if (!can('organization.departments.read')) {
    return null
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ListPanel
        fill
        header={
          <DepartmentsHeader
            refreshing={query.isFetching || Boolean(seconds)}
            createBlocked={writer.blocked || parent?.status === 'disabled'}
            onRefresh={() => void query.refetch()}
            onCreate={() => open({ kind: 'create', parent })}
          />
        }
      >
        <DepartmentsFilters
          search={search}
          status={status}
          parent={parent}
          onSearch={(value) => {
            setSearch(value)
            setPage(1)
          }}
          onStatus={(value) => {
            setStatus(value)
            setPage(1)
          }}
          onBack={() => void back()}
          onAll={() => navigateParent()}
        />
        {Boolean(navigationError) && <ErrorNotice error={navigationError} />}
        {!dialog && <BusinessWriteNotice writer={writer} />}
        {query.isPending && <PageLoading />}
        {query.error && (
          <div className="grid justify-items-start gap-2 p-4">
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
        {allowed && query.data && (
          <>
            <DepartmentsList
              departments={query.data.items}
              onOpen={(item, button) => {
                trigger.current = button
                setSelected(item.id)
              }}
            />
            <ListPanelFooter>
              <Pagination
                pagination={query.data.pagination}
                onPageChange={setPage}
                disabled={query.isFetching}
              />
            </ListPanelFooter>
          </>
        )}
      </ListPanel>
      <DepartmentDetail
        organizationId={organizationId}
        id={selected}
        blocked={writer.blocked}
        onClose={closeDetail}
        onChildren={navigateParent}
        onCreateChild={(item) => open({ kind: 'create', parent: item })}
        onEdit={(version) => open({ kind: 'edit', version })}
        onStatus={(version, intent) => open({ kind: 'status', version, intent })}
      />
      <DepartmentDialogs
        organizationId={organizationId}
        model={model}
        writable={can('organization.departments.write')}
      />
    </div>
  )
}
