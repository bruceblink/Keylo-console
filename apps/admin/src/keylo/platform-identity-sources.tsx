import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, RefreshCw } from 'lucide-react'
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
import { type PlatformIdentitySource } from './platform-identity-source-contracts'
import { PlatformIdentitySourceDrawer } from './platform-identity-source-detail'
import { IdentitySourceFilters } from './platform-identity-source-filters'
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

function PlatformIdentitySourcesContent() {
  const writer = useBusinessWrite({ type: 'platform' }, 'identity-sources')
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.identity_sources.read') &&
    session.platform_permissions.includes('platform.identity_sources.write')
  const [detailId, setDetailId] = useState<string>()
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<Status>()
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
    setDetailId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  return (
    <div className="min-w-0 md:flex md:flex-1 md:flex-col">
      {!detailId && <BusinessWriteNotice writer={writer} />}
      <ListPanel fill>
        <ListPanelToolbar>
          <PageHeader
            compact
            title={m.keylo_identity_sources_page()}
            description={m.keylo_identity_sources_description()}
            actions={
              <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
                <RefreshCw aria-hidden="true" />
                {m.keylo_data_refresh()}
              </Button>
            }
          />
        </ListPanelToolbar>
        <IdentitySourceFilters
          onChange={(nextQ, nextStatus) => {
            setQ(nextQ)
            setStatus(nextStatus)
            setPage(1)
          }}
        />
        {query.isPending ? (
          <p role="status" className="p-4 text-center text-sm">
            {m.keylo_loading()}
          </p>
        ) : query.isError ? (
          <div className="grid justify-items-start gap-3 p-4">
            <ErrorNotice error={query.error} seconds={seconds} />
            <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
              {m.keylo_retry()}
            </Button>
          </div>
        ) : (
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
        )}
      </ListPanel>
      <PlatformIdentitySourceDrawer
        id={detailId}
        onClose={closeDetail}
        writer={writer}
        operationTarget={operationTarget}
        onSubmitTarget={setOperationTarget}
        onRefreshList={() => void query.refetch()}
      />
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
