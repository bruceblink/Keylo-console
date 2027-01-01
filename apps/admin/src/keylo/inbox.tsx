import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { resourcesEnabled } from './business-access'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { type InboxQuery } from './inbox-contracts'
import { InboxDetailDrawer } from './inbox-detail'
import { InboxFilters, InboxList } from './inbox-list'
import { InboxRelatedLinks } from './inbox-related-links'
import { ListPanel, ListPanelFooter } from './list-panel'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { keyloQueries, useKeylo } from './store'
import { usePageTitle } from './title'

type Filters = Omit<InboxQuery, 'page' | 'page_size'>
type InboxPageData = Awaited<ReturnType<typeof keyloClient.listInboxMessages>>

function useInboxList(prefix: readonly unknown[], filters: Filters, page: number) {
  const { handleError } = useOrgAccess()
  return useQuery({
    queryKey: [...prefix, 'list', page, filters],
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.listInboxMessages({ ...filters, page, page_size: 20 }, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: (current) => !current.state.error,
  })
}

function InboxResults({
  query,
  data,
  invalidPage,
  seconds,
  onOpen,
  onPageChange,
}: {
  query: UseQueryResult<InboxPageData>
  data: InboxPageData | undefined
  invalidPage: boolean
  seconds: number
  onOpen: (id: string, button: HTMLButtonElement) => void
  onPageChange: (page: number) => void
}) {
  if (query.isPending || query.isFetching || invalidPage) {
    return <PageLoading />
  }
  if (query.isError) {
    return (
      <div className="grid justify-items-center gap-3 py-16">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button variant="outline" disabled={Boolean(seconds)} onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  if (!data) {
    return null
  }
  return (
    <>
      {data.items.length ? (
        <InboxList items={data.items} onOpen={onOpen} />
      ) : (
        <p className="text-muted-foreground py-16 text-center text-sm">{m.keylo_inbox_empty()}</p>
      )}
      <ListPanelFooter>
        <Pagination pagination={data.pagination} onPageChange={onPageChange} />
      </ListPanelFooter>
    </>
  )
}

function InboxContent({
  userId,
  organizationId,
  scopeVersion,
}: {
  userId: string
  organizationId: string | undefined
  scopeVersion: number
}) {
  const [filters, setFilters] = useState<Filters>({})
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string>()
  const [unavailable, setUnavailable] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const prefix = ['keylo', 'inbox', userId, organizationId ?? '', scopeVersion] as const
  const query = useInboxList(prefix, filters, page)
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const writer = useBusinessWrite({ type: 'inbox', userId, organizationId }, 'inbox')
  const data = !query.isError && !query.isFetching ? query.data : undefined
  const lastPage = Math.max(1, data?.pagination.total_pages ?? 1)
  useEffect(() => {
    if (data && page > lastPage) {
      setPage(lastPage)
    }
  }, [data, page, lastPage])

  function refresh() {
    setUnavailable(false)
    void keyloQueries.invalidateQueries({ queryKey: prefix })
  }
  function close() {
    setSelected(undefined)
    requestAnimationFrame(() => {
      if (trigger.current?.isConnected) {
        trigger.current.focus()
      } else {
        document.getElementById('inbox-search')?.focus()
      }
    })
  }
  function hideUnavailable() {
    setUnavailable(true)
    close()
    void keyloQueries.invalidateQueries({ queryKey: [...prefix, 'list'] })
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <PageHeader
        title={m.keylo_inbox_title()}
        description={m.keylo_inbox_description()}
        actions={
          <Button
            variant="outline"
            disabled={query.isFetching || Boolean(seconds)}
            onClick={refresh}
          >
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
        }
      />
      {unavailable && (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_inbox_unavailable()}
        </p>
      )}
      {!selected && <BusinessWriteNotice writer={writer} />}
      <ListPanel fill inset>
        <div className="border-border grid gap-2 border-b px-4 py-3">
          <InboxRelatedLinks context="inbox" />
          {data && page <= lastPage && (
            <p role="status" className="text-sm font-medium">
              {m.keylo_inbox_unread_count()}{' '}
              <span className="tabular-nums">{data.unread_count}</span>
            </p>
          )}
        </div>
        <InboxFilters
          filters={filters}
          onChange={(next) => {
            setFilters(next)
            setPage(1)
          }}
        />
        <InboxResults
          query={query}
          data={data}
          invalidPage={Boolean(data && page > lastPage)}
          seconds={seconds}
          onPageChange={setPage}
          onOpen={(id, button) => {
            trigger.current = button
            setUnavailable(false)
            writer.clear()
            setSelected(id)
          }}
        />
      </ListPanel>
      {selected && (
        <InboxDetailDrawer
          key={selected}
          id={selected}
          queryPrefix={prefix}
          writer={writer}
          onClose={close}
          onUnavailable={hideUnavailable}
        />
      )}
    </div>
  )
}

/** 会话或组织变化时卸载页面，旧收件记录和未读数不再显示。 */
export function InboxPage() {
  usePageTitle(m.keylo_inbox_title())
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  if (
    !session ||
    !resourcesEnabled(bootstrap) ||
    transitioning ||
    logoutUncertain ||
    organizationUncertain ||
    deniedPaths.includes('/inbox')
  ) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {m.keylo_inbox_denied()}
      </p>
    )
  }
  return (
    <InboxContent
      key={String(scopeVersion)}
      userId={session.user.id}
      organizationId={session.active_organization_id}
      scopeVersion={scopeVersion}
    />
  )
}
