import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListFilterBar,
  ListFilterSelect,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { Can, useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import {
  applicationSearchSchema,
  applicationStatusSchema,
  type Application,
  type ApplicationStatus,
} from './organization-application-contracts'
import { ApplicationDetailDrawer } from './organization-application-detail'
import { ApplicationDialog, type ApplicationDialogState } from './organization-application-dialog'
import {
  applicationKindLabels as kindLabels,
  applicationStatusLabels as statusLabels,
} from './organization-application-labels'
import { PageLoading } from './page-loading'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  return (
    <ListStatus tone={status === 'active' ? 'success' : 'neutral'}>
      {statusLabels[status]()}
    </ListStatus>
  )
}

function ApplicationFilters({
  hasFilters,
  onChange,
}: {
  hasFilters: boolean
  onChange: (q: string | undefined, status: ApplicationStatus | undefined) => void
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ApplicationStatus>()
  const [invalid, setInvalid] = useState(false)
  function apply(nextStatus: ApplicationStatus | undefined) {
    const parsed = applicationSearchSchema.safeParse(search)
    if (!parsed.success && (search.trim() || /\p{Cc}/u.test(search))) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setStatus(nextStatus)
    onChange(parsed.success ? parsed.data : undefined, nextStatus)
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        apply(status)
      }}
    >
      <ListFilterBar
        actions={
          <>
            <Button type="submit" className="h-9 pointer-coarse:h-11">
              {m.keylo_applications_query()}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-9 pointer-coarse:h-11"
              disabled={!search && !status && !hasFilters}
              onClick={() => {
                setSearch('')
                setStatus(undefined)
                setInvalid(false)
                onChange(undefined, undefined)
              }}
            >
              {m.keylo_applications_clear()}
            </Button>
          </>
        }
      >
        <label htmlFor="application-search" className="sr-only">
          {m.keylo_applications_search()}
        </label>
        <Input
          id="application-search"
          type="search"
          className="h-9 min-w-0 flex-1 basis-48 pointer-coarse:h-11"
          placeholder={m.keylo_applications_search()}
          value={search}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'application-search-error' : undefined}
          onChange={(event) => {
            setSearch(event.target.value)
            setInvalid(false)
          }}
        />
        <label htmlFor="application-status" className="sr-only">
          {m.keylo_applications_status()}
        </label>
        <ListFilterSelect
          id="application-status"
          value={status ?? ''}
          onChange={(event) =>
            apply(applicationStatusSchema.optional().parse(event.target.value || undefined))
          }
        >
          <option value="">{m.keylo_applications_all()}</option>
          {applicationStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]()}
            </option>
          ))}
        </ListFilterSelect>
        {invalid && (
          <p id="application-search-error" role="alert" className="text-destructive w-full text-sm">
            {m.keylo_applications_search_invalid()}
          </p>
        )}
      </ListFilterBar>
    </form>
  )
}

function ApplicationList({
  items,
  onOpen,
}: {
  items: Application[]
  onOpen?: (id: string) => void
}) {
  function name(item: Application) {
    return onOpen ? (
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 text-start wrap-anywhere"
        onClick={() => onOpen(item.id)}
      >
        {item.name}
      </Button>
    ) : (
      item.name
    )
  }
  function detail(item: Application) {
    return (
      onOpen && (
        <Button
          type="button"
          variant="outline"
          aria-label={`${m.keylo_applications_detail()} · ${item.name}`}
          onClick={() => onOpen(item.id)}
        >
          <Eye aria-hidden="true" />
          {m.keylo_applications_detail()}
        </Button>
      )
    )
  }
  return (
    <>
      <div className="hidden @sm/list-panel:block">
        <ListTable label={m.keylo_applications_page()}>
          <ListHeader>
            <ListRow>
              <ListHead>{m.keylo_applications_name()}</ListHead>
              <ListHead>{m.keylo_applications_slug()}</ListHead>
              <ListHead>{m.keylo_applications_kind()}</ListHead>
              <ListHead>{m.keylo_applications_status()}</ListHead>
              {onOpen && <ListHead className="text-end">{m.business_details()}</ListHead>}
            </ListRow>
          </ListHeader>
          <ListBody>
            {items.map((item) => (
              <ListRow key={item.id}>
                <ListCell className="font-medium wrap-anywhere whitespace-normal">
                  {name(item)}
                </ListCell>
                <ListCell className="wrap-anywhere whitespace-normal">{item.slug}</ListCell>
                <ListCell>{kindLabels[item.kind]()}</ListCell>
                <ListCell>
                  <ApplicationStatusBadge status={item.status} />
                </ListCell>
                {onOpen && <ListCell className="text-end">{detail(item)}</ListCell>}
              </ListRow>
            ))}
          </ListBody>
        </ListTable>
      </div>
      <ul className="divide-border divide-y @sm/list-panel:hidden">
        {items.map((item) => (
          <li key={item.id} className="grid min-w-0 gap-2 px-4 py-3 wrap-anywhere">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-medium">{name(item)}</span>
              <ApplicationStatusBadge status={item.status} />
            </div>
            <dl className="text-muted-foreground grid gap-1 text-sm">
              <div>
                <dt className="inline">{m.keylo_applications_slug()} · </dt>
                <dd className="inline">{item.slug}</dd>
              </div>
              <div>
                <dt className="inline">{m.keylo_applications_kind()} · </dt>
                <dd className="inline">{kindLabels[item.kind]()}</dd>
              </div>
            </dl>
            {onOpen && <div className="justify-self-start">{detail(item)}</div>}
          </li>
        ))}
      </ul>
    </>
  )
}

function useApplicationsPage(organizationId: string) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<ApplicationStatus>()
  const [selected, setSelected] = useState<string>()
  const [dialog, setDialog] = useState<ApplicationDialogState>()
  const writer = useBusinessWrite(
    { type: 'organization', organizationId },
    'applications',
    (id) => {
      setDialog(undefined)
      if (id) {
        setSelected(id)
      }
    },
  )
  const canManage = can('organization.applications.read') && can('organization.applications.write')
  function open(next: ApplicationDialogState) {
    writer.clear()
    setDialog(next)
  }
  function done(id?: string) {
    setDialog(undefined)
    if (id) {
      setSelected(id)
    }
  }
  function filter(nextQ: string | undefined, nextStatus: ApplicationStatus | undefined) {
    setQ(nextQ)
    setStatus(nextStatus)
    setPage(1)
  }
  const params = { page, page_size: 20, q, status }
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'applications', version, params],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.listOrganizationApplications(organizationId, params, signal),
        handleError,
      ),
    enabled: can('organization.applications.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  async function refreshSummary() {
    const result = await query.refetch()
    if (result.isError || !result.data?.items.some((item) => item.id === selected)) {
      setSelected((current) => (current === selected ? undefined : current))
    }
  }
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return {
    canManage,
    canViewOidc: can('organization.oidc_clients.read'),
    selected,
    setSelected,
    dialog,
    setDialog,
    writer,
    open,
    done,
    query,
    summary: query.isError ? undefined : query.data?.items.find((item) => item.id === selected),
    refreshSummary,
    seconds,
    filter,
    hasFilters: Boolean(q || status),
    setPage,
  }
}

function ApplicationsContent({ organizationId }: { organizationId: string }) {
  const {
    canManage,
    canViewOidc,
    selected,
    setSelected,
    dialog,
    setDialog,
    writer,
    open,
    done,
    query,
    summary,
    refreshSummary,
    seconds,
    filter,
    hasFilters,
    setPage,
  } = useApplicationsPage(organizationId)
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ListPanel fill>
        <ListPanelToolbar>
          <PageHeader
            compact
            title={m.keylo_applications_page()}
            description={m.keylo_applications_description()}
            actions={
              <>
                <Button
                  variant="outline"
                  disabled={query.isFetching || Boolean(seconds)}
                  onClick={() => void query.refetch()}
                >
                  <RefreshCw aria-hidden="true" />
                  {m.keylo_data_refresh()}
                </Button>
                <Can permission="organization.applications.write">
                  <Button
                    type="button"
                    disabled={!canManage || writer.blocked}
                    onClick={() => open({ kind: 'create' })}
                  >
                    <Plus aria-hidden="true" />
                    {m.keylo_applications_create()}
                  </Button>
                </Can>
              </>
            }
          />
        </ListPanelToolbar>
        {!dialog && (!selected || !canManage) && <BusinessWriteNotice writer={writer} />}
        <ApplicationFilters hasFilters={hasFilters} onChange={filter} />
        {query.isPending ? (
          <PageLoading />
        ) : query.isError ? (
          <div className="grid justify-items-start gap-3 p-4">
            <ErrorNotice error={query.error} seconds={seconds} />
            <Button
              variant="outline"
              disabled={Boolean(seconds)}
              onClick={() => void query.refetch()}
            >
              {m.keylo_retry()}
            </Button>
          </div>
        ) : (
          <>
            {query.data.items.length ? (
              <ApplicationList
                items={query.data.items}
                onOpen={canManage || canViewOidc ? setSelected : undefined}
              />
            ) : (
              <ListEmptyState>{m.keylo_applications_empty()}</ListEmptyState>
            )}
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
      {selected && (canManage || canViewOidc) && (
        <ApplicationDetailDrawer
          organizationId={organizationId}
          id={selected}
          summary={summary}
          summaryFetching={query.isFetching}
          onRefreshSummary={() => void refreshSummary()}
          blocked={writer.blocked}
          notice={<BusinessWriteNotice writer={writer} />}
          onClose={() => setSelected(undefined)}
          onEdit={(version) => open({ kind: 'edit', version })}
          onStatus={(version, intent) => open({ kind: 'status', version, intent })}
        />
      )}
      {dialog && canManage && (
        <ApplicationDialog
          organizationId={organizationId}
          dialog={dialog}
          writer={writer}
          onClose={() => setDialog(undefined)}
          onDone={done}
        />
      )}
    </div>
  )
}

export function ApplicationsPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_applications_page())
  const version = useKeylo((state) => state.scopeVersion)
  return (
    <ApplicationsContent key={`${organizationId}:${version}`} organizationId={organizationId} />
  )
}
