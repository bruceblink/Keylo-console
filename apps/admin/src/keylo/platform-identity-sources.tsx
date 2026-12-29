import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, Search } from 'lucide-react'
import { useState } from 'react'

import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { platformDirectoryParamsSchema, type PlatformDirectoryParams } from './contracts'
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
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/identity-sources'
type Status = PlatformDirectoryParams['status']

const typeLabels: Record<PlatformIdentitySource['source_type'], () => string> = {
  local_password: m.keylo_identity_sources_local_password,
  oauth2: m.keylo_identity_sources_oauth2,
  oidc_upstream: m.keylo_identity_sources_oidc_upstream,
  ldap: m.keylo_identity_sources_ldap,
}

function IdentitySourceList({ sources }: { sources: PlatformIdentitySource[] }) {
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
              {source.name || '—'}
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">
              {source.display_name || '—'}
            </ListCell>
            <ListCell>{typeLabels[source.source_type]()}</ListCell>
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

export function PlatformIdentitySourcesPage() {
  usePageTitle(m.keylo_identity_sources_page())
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<Status>()
  const [invalidSearch, setInvalidSearch] = useState(false)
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

  function apply(nextStatus: Status) {
    const parsed = platformDirectoryParamsSchema.shape.q.safeParse(search)
    if (!parsed.success && (search.trim() || /\p{Cc}/u.test(search))) {
      setInvalidSearch(true)
      return
    }
    setInvalidSearch(false)
    setQ(parsed.success ? parsed.data : undefined)
    setStatus(nextStatus)
    setPage(1)
  }

  return (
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
      <form
        className="border-border grid gap-3 border-b px-4 py-3 @md/list-panel:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] @md/list-panel:items-start"
        onSubmit={(event) => {
          event.preventDefault()
          apply(status)
        }}
      >
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="identity-source-search" className="text-sm font-medium">
            {m.keylo_identity_sources_search()}
          </label>
          <div className="flex min-w-0 gap-2">
            <Input
              id="identity-source-search"
              value={search}
              aria-invalid={invalidSearch}
              aria-describedby={invalidSearch ? 'identity-source-search-error' : undefined}
              onChange={(event) => {
                setSearch(event.target.value)
                setInvalidSearch(false)
              }}
            />
            <Button type="submit" variant="outline" aria-label={m.keylo_identity_sources_search()}>
              <Search aria-hidden="true" />
            </Button>
          </div>
          {invalidSearch && (
            <p id="identity-source-search-error" role="alert" className="text-destructive text-sm">
              {m.keylo_platform_accounts_search_invalid()}
            </p>
          )}
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="identity-source-status" className="text-sm font-medium">
            {m.keylo_member_status()}
          </label>
          <select
            id="identity-source-status"
            className="border-input bg-background h-8 min-w-0 rounded-md border px-3 text-sm"
            value={status ?? ''}
            onChange={(event) =>
              apply(
                platformDirectoryParamsSchema.shape.status.parse(event.target.value || undefined),
              )
            }
          >
            <option value="">{m.keylo_platform_accounts_all()}</option>
            <option value="active">{m.keylo_profile_enabled()}</option>
            <option value="disabled">{m.keylo_member_disabled()}</option>
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          className="justify-self-start @md/list-panel:mt-6"
          onClick={() => {
            setSearch('')
            setInvalidSearch(false)
            setQ(undefined)
            setStatus(undefined)
            setPage(1)
          }}
        >
          {m.keylo_platform_accounts_reset()}
        </Button>
      </form>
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
            <IdentitySourceList sources={query.data.items} />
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
  )
}
