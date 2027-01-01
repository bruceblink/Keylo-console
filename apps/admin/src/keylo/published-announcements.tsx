import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { readBusinessScope } from './business-read'
import { BusinessPage, BusinessRefreshButton } from './business-ui'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import type { DirectoryPage } from './directory-query'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { InboxRelatedLinks } from './inbox-related-links'
import { ListEmptyState, ListPanelFooter } from './list-panel'
import { AccessNotice } from './org-route'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { PublishedAnnouncementCard } from './published-announcement'
import { useKeylo } from './store'

export function PublishedAnnouncementsPage() {
  const { scopeVersion } = useKeylo()
  return <PublishedAnnouncementsContent key={scopeVersion} />
}

function PublishedAnnouncementResults({
  query,
  seconds,
  onPageChange,
}: {
  query: UseQueryResult<Awaited<ReturnType<typeof keyloClient.listPublishedAnnouncements>>>
  seconds: number
  onPageChange: (page: number) => void
}) {
  if (query.isPending) {
    return <PageLoading />
  }
  if (query.isError) {
    return (
      <div className="grid justify-items-start gap-3 px-4 py-6 sm:px-5">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button
          variant="outline"
          disabled={Boolean(seconds) || query.isFetching}
          onClick={() => void query.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  if (!query.data.items.length) {
    return <ListEmptyState>{m.keylo_published_empty()}</ListEmptyState>
  }
  return (
    <>
      <div className="grid gap-3 p-4 sm:grid-cols-2 sm:px-5">
        {query.data.items.map((item) => (
          <PublishedAnnouncementCard key={`${item.scope}:${item.id}`} announcement={item} />
        ))}
      </div>
      <ListPanelFooter>
        <Pagination
          pagination={query.data.pagination}
          onPageChange={onPageChange}
          disabled={query.isFetching || Boolean(seconds)}
        />
      </ListPanelFooter>
    </>
  )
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
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const lastPage = Math.max(1, query.data?.pagination.total_pages ?? 1)
  useEffect(() => {
    if (!query.isFetching && !query.isError && query.data && page > lastPage) {
      setPage(lastPage)
    }
  }, [query.isFetching, query.isError, query.data, page, lastPage])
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
    <BusinessPage
      title={m.keylo_published_page()}
      description={m.keylo_published_description()}
      actions={
        <BusinessRefreshButton
          busy={query.isFetching || Boolean(seconds)}
          onRefresh={() => void query.refetch()}
        />
      }
    >
      <div className="border-border grid gap-2 border-b px-4 py-3 sm:px-5">
        <p className="text-muted-foreground text-sm wrap-anywhere">{scopeLabel}</p>
        <InboxRelatedLinks context="published" />
      </div>
      <DirectoryListFilter
        label={m.keylo_directory_announcement_search()}
        value={filters}
        onApply={(next) => {
          setFilters(next)
          setPage(1)
        }}
      />
      <PublishedAnnouncementResults query={query} seconds={seconds} onPageChange={setPage} />
    </BusinessPage>
  )
}
