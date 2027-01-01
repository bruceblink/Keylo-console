import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, Plus, RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { readBusinessScope } from './business-read'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { type PlatformDirectoryParams } from './contracts'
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
  ListStatus,
  ListTable,
} from './list-panel'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { type PlatformIdentitySource } from './platform-identity-source-contracts'
import { PlatformIdentitySourceDrawer } from './platform-identity-source-detail'
import { IdentitySourceFilters } from './platform-identity-source-filters'
import { IdentitySourceForm } from './platform-identity-source-form'
import { identitySourceTypeLabels } from './platform-identity-source-labels'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/identity-sources'
type Status = PlatformDirectoryParams['status']

function IdentitySourceList({
  sources,
  onDetail,
}: {
  sources: PlatformIdentitySource[]
  onDetail?: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <ListTable label={m.keylo_identity_sources_page()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_identity_sources_name()}</ListHead>
          <ListHead>{m.keylo_profile_display_name()}</ListHead>
          <ListHead>{m.keylo_identity_sources_type()}</ListHead>
          <ListHead>{m.keylo_member_status()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {sources.map((source) => (
          <ListRow key={source.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal">
              {onDetail ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                  aria-label={m.keylo_identity_sources_view({ name: source.name })}
                  onClick={(event) => onDetail(source.id, event.currentTarget)}
                >
                  <span className="min-w-0 wrap-anywhere">{source.name || '—'}</span>
                  <Eye aria-hidden="true" className="size-3.5 shrink-0" />
                </Button>
              ) : (
                source.name || '—'
              )}
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">
              {source.display_name || '—'}
            </ListCell>
            <ListCell>{identitySourceTypeLabels[source.source_type]()}</ListCell>
            <ListCell>
              <ListStatus tone={source.active ? 'success' : 'neutral'}>
                {source.active ? m.keylo_profile_enabled() : m.keylo_member_disabled()}
              </ListStatus>
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function useIdentitySourceDirectory() {
  const writer = useBusinessWrite({ type: 'platform' }, 'identity-sources')
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.identity_sources.read') &&
    session.platform_permissions.includes('platform.identity_sources.write')
  const [detailId, setDetailId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [filterKey, setFilterKey] = useState(0)
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<Status>()
  function created(id: string) {
    setCreating(false)
    setQ(undefined)
    setStatus(undefined)
    setPage(1)
    setFilterKey((key) => key + 1)
    setDetailId(id)
  }
  function updated(id: string) {
    setEditing(false)
    setDetailId(id)
  }
  const createWriter = useBusinessWrite({ type: 'platform' }, 'identity-source-create', created)
  const updateWriter = useBusinessWrite({ type: 'platform' }, 'identity-source-update', updated)
  const params = { page, page_size: 20, q, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'identity-sources', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformIdentitySources(params, signal),
        version,
        path,
      ),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const refreshing = query.isFetching || Boolean(seconds)

  function closeDetail() {
    if (writer.feedback.busy) {
      return
    }
    writer.clear()
    setEditing(false)
    setDetailId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  return {
    writer,
    writable,
    detailId,
    setDetailId,
    creating,
    setCreating,
    editing,
    setEditing,
    filterKey,
    setQ,
    setStatus,
    setPage,
    operationTarget,
    setOperationTarget,
    trigger,
    createWriter,
    updateWriter,
    created,
    updated,
    closeDetail,
    query,
    seconds,
    refreshing,
  }
}

function IdentitySourceResults({
  directory,
}: {
  directory: ReturnType<typeof useIdentitySourceDirectory>
}) {
  const { query, refreshing, seconds, writable, trigger, setDetailId, setPage } = directory
  if (query.isPending) {
    return <PageLoading />
  }
  if (query.isError) {
    return (
      <div className="grid justify-items-start gap-3 p-4">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  return (
    <>
      {query.data.items.length > 0 ? (
        <IdentitySourceList
          sources={query.data.items}
          onDetail={
            writable
              ? (id, button) => {
                  trigger.current = button
                  setDetailId(id)
                }
              : undefined
          }
        />
      ) : (
        <p className="text-muted-foreground py-16 text-center text-sm">
          {m.keylo_identity_sources_empty()}
        </p>
      )}
      <ListPanelFooter>
        <Pagination
          pagination={query.data.pagination}
          onPageChange={setPage}
          disabled={refreshing}
        />
      </ListPanelFooter>
    </>
  )
}

function PlatformIdentitySourcesContent() {
  const directory = useIdentitySourceDirectory()
  const {
    writer,
    writable,
    detailId,
    creating,
    setCreating,
    editing,
    setEditing,
    filterKey,
    setQ,
    setStatus,
    setPage,
    operationTarget,
    setOperationTarget,
    trigger,
    createWriter,
    updateWriter,
    created,
    updated,
    closeDetail,
    query,
    refreshing,
  } = directory

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {!detailId && <BusinessWriteNotice writer={writer} />}
      {!creating && <BusinessWriteNotice writer={createWriter} />}
      {!detailId && <BusinessWriteNotice writer={updateWriter} />}
      <ListPanel
        fill
        header={
          <ListPanelToolbar>
            <PageHeader
              compact
              title={m.keylo_identity_sources_page()}
              description={m.keylo_identity_sources_description()}
              actions={
                <>
                  <Button
                    variant="outline"
                    disabled={refreshing}
                    onClick={() => void query.refetch()}
                  >
                    <RefreshCw aria-hidden="true" />
                    {m.keylo_data_refresh()}
                  </Button>
                  {writable && (
                    <Button
                      type="button"
                      disabled={createWriter.blocked || createWriter.feedback.busy}
                      onClick={(event) => {
                        trigger.current = event.currentTarget
                        createWriter.clear()
                        setCreating(true)
                      }}
                    >
                      <Plus aria-hidden="true" />
                      {m.keylo_identity_sources_create()}
                    </Button>
                  )}
                </>
              }
            />
          </ListPanelToolbar>
        }
      >
        <IdentitySourceFilters
          key={filterKey}
          onChange={(nextQ, nextStatus) => {
            setQ(nextQ)
            setStatus(nextStatus)
            setPage(1)
          }}
        />
        <IdentitySourceResults directory={directory} />
      </ListPanel>
      <PlatformIdentitySourceDrawer
        id={detailId}
        onClose={closeDetail}
        writer={writer}
        operationTarget={operationTarget}
        onSubmitTarget={setOperationTarget}
        onRefreshList={() => void query.refetch()}
        updateWriter={updateWriter}
        editing={editing}
        onEdit={() => setEditing(true)}
        onCloseEdit={() => setEditing(false)}
        onSaved={updated}
      />
      {creating && (
        <IdentitySourceForm
          writer={createWriter}
          onClose={() => {
            setCreating(false)
            const button = trigger.current
            requestAnimationFrame(() => {
              if (button?.isConnected) {
                button.focus()
              }
            })
          }}
          onSaved={created}
          onConflict={async () => {
            await query.refetch()
          }}
        />
      )}
    </div>
  )
}

export function PlatformIdentitySourcesPage() {
  usePageTitle(m.keylo_identity_sources_page())
  const { scopeVersion, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  if (transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return <PlatformIdentitySourcesContent key={scopeVersion} />
}
