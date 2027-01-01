import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import type { DirectoryPage } from './directory-query'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListEmptyState, ListPanel } from './list-panel'
import { AccessNotice } from './org-route'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { PublishedAnnouncementCard } from './published-announcement'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function PublishedAnnouncementsPage() {
  const { scopeVersion } = useKeylo()
  return <PublishedAnnouncementsContent key={scopeVersion} />
}

function PublishedAnnouncementsContent() {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const scope = currentBusinessScope(session)
  const organizationId = scope.type === 'organization' ? scope.organizationId : ''
  const scopeLabel =
    scope.type === 'organization'
      ? `${m.keylo_current_org()}: ${session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId}`
      : m.keylo_scope_platform()
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<DirectoryPage>({})
  usePageTitle(m.keylo_published_page())
  const enabled =
    resourcesEnabled(bootstrap) &&
    !transitioning &&
    !logoutUncertain &&
    !organizationUncertain &&
    !deniedPaths.includes('/inbox/announcements')
  const query = useQuery({
    queryKey: [
      'keylo',
      'published-announcements',
      scope.type,
      organizationId,
      scopeVersion,
      filters,
      page,
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () =>
          scope.type === 'organization'
            ? keyloClient.listPublishedOrganizationAnnouncements(
                organizationId,
                { ...filters, page, page_size: 20 },
                signal,
              )
            : keyloClient.listPublishedAnnouncements({ ...filters, page, page_size: 20 }, signal),
        scopeVersion,
        '/inbox/announcements',
      ),
    enabled,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (transitioning) {
    return <p role="status">{m.keylo_session_transition()}</p>
  }
  if (!enabled) {
    return (
      <AccessNotice
        title={m.keylo_published_page()}
        message={
          resourcesEnabled(bootstrap) ? m.keylo_access_changed() : m.keylo_workbench_disabled()
        }
        canRefresh={resourcesEnabled(bootstrap)}
      />
    )
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <PageHeader title={m.keylo_published_page()} description={m.keylo_published_description()} />
      <p className="text-muted-foreground text-sm wrap-anywhere">{scopeLabel}</p>
      <ListPanel>
        <DirectoryListFilter
          label={m.keylo_directory_announcement_search()}
          value={filters}
          onApply={(next) => {
            setFilters(next)
            setPage(1)
          }}
        />
        {query.isPending && <PageLoading />}
        {query.isError && (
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
        {!query.isError &&
          query.data &&
          (query.data.items.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {query.data.items.map((item) => (
                  <PublishedAnnouncementCard key={`${item.scope}:${item.id}`} announcement={item} />
                ))}
              </div>
              <Pagination
                pagination={query.data.pagination}
                onPageChange={setPage}
                disabled={query.isFetching || Boolean(seconds)}
              />
            </>
          ) : (
            <ListEmptyState>{m.keylo_published_empty()}</ListEmptyState>
          ))}
      </ListPanel>
    </div>
  )
}
