import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, RefreshCw, Search } from 'lucide-react'
import { useRef, useState } from 'react'

import { getBusinessAccess } from './business-access'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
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
  ListTable,
} from './list-panel'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import {
  platformAccountParamsSchema,
  type PlatformAccount,
  type PlatformAccountParams,
} from './platform-account-contracts'
import { AccountStatus, accountClassLabel, PlatformAccountDrawer } from './platform-accounts-detail'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type Filters = Pick<PlatformAccountParams, 'q' | 'status' | 'user_class'>

function AccountFilters({
  filters,
  onChange,
}: {
  filters: Filters
  onChange: (filters: Filters) => void
}) {
  const [search, setSearch] = useState(filters.q ?? '')
  const [invalidSearch, setInvalidSearch] = useState(false)

  function apply(next: Filters) {
    const parsed = platformAccountParamsSchema.shape.q.safeParse(search)
    if (!parsed.success && (search.trim() || /\p{Cc}/u.test(search))) {
      setInvalidSearch(true)
      return
    }
    setInvalidSearch(false)
    onChange({ ...next, q: parsed.success ? parsed.data : undefined })
  }

  return (
    <form
      className="border-border @container border-b px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        apply(filters)
      }}
    >
      <div className="grid min-w-0 gap-3 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] @2xl:items-end">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="platform-account-search" className="text-sm font-medium">
            {m.keylo_platform_accounts_search()}
          </label>
          <div className="flex min-w-0 gap-2">
            <Input
              id="platform-account-search"
              value={search}
              placeholder={m.keylo_platform_accounts_search_placeholder()}
              aria-invalid={invalidSearch}
              aria-describedby={invalidSearch ? 'platform-account-search-error' : undefined}
              onChange={(event) => {
                setSearch(event.target.value)
                setInvalidSearch(false)
              }}
            />
            <Button type="submit" variant="outline" aria-label={m.keylo_platform_accounts_search()}>
              <Search aria-hidden="true" />
            </Button>
          </div>
          {invalidSearch && (
            <p id="platform-account-search-error" role="alert" className="text-destructive text-sm">
              {m.keylo_platform_accounts_search_invalid()}
            </p>
          )}
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="platform-account-class" className="text-sm font-medium">
            {m.keylo_platform_accounts_class()}
          </label>
          <select
            id="platform-account-class"
            className="border-input bg-background h-8 min-w-0 rounded-md border px-3 text-sm"
            value={filters.user_class ?? ''}
            onChange={(event) =>
              apply({
                ...filters,
                user_class: (event.target.value || undefined) as
                  | PlatformAccount['user_class']
                  | undefined,
              })
            }
          >
            <option value="">{m.keylo_platform_accounts_all()}</option>
            <option value="internal_employee">{m.keylo_platform_accounts_internal()}</option>
            <option value="external_customer">{m.keylo_platform_accounts_external()}</option>
          </select>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="platform-account-status" className="text-sm font-medium">
            {m.keylo_platform_accounts_status()}
          </label>
          <select
            id="platform-account-status"
            className="border-input bg-background h-8 min-w-0 rounded-md border px-3 text-sm"
            value={filters.status ?? ''}
            onChange={(event) =>
              apply({
                ...filters,
                status: (event.target.value || undefined) as PlatformAccount['status'] | undefined,
              })
            }
          >
            <option value="">{m.keylo_platform_accounts_all()}</option>
            <option value="active">{m.keylo_platform_accounts_active()}</option>
            <option value="disabled">{m.keylo_platform_accounts_disabled()}</option>
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setSearch('')
            setInvalidSearch(false)
            onChange({})
          }}
        >
          {m.keylo_platform_accounts_reset()}
        </Button>
      </div>
    </form>
  )
}

function AccountList({
  accounts,
  onDetail,
}: {
  accounts: PlatformAccount[]
  onDetail: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <ListTable label={m.keylo_platform_accounts_page()}>
      <ListHeader>
        <ListRow>
          <ListHead className="min-w-24 @sm/list-panel:w-3/5">
            {m.keylo_platform_accounts_name()}
          </ListHead>
          <ListHead>{m.keylo_platform_accounts_class()}</ListHead>
          <ListHead>{m.keylo_platform_accounts_status()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {accounts.map((account) => (
          <ListRow key={account.id}>
            <ListCell className="min-w-24 font-medium wrap-anywhere whitespace-normal">
              <Button
                type="button"
                variant="ghost"
                className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                aria-label={m.keylo_platform_accounts_view({ name: account.name })}
                onClick={(event) => onDetail(account.id, event.currentTarget)}
              >
                <span className="min-w-0 wrap-anywhere">{account.name}</span>
                <Eye aria-hidden="true" className="size-3.5 shrink-0" />
              </Button>
            </ListCell>
            <ListCell>{accountClassLabel(account.user_class)}</ListCell>
            <ListCell>
              <AccountStatus status={account.status} />
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function AccountsHeader({ refresh, disabled }: { refresh: () => void; disabled: boolean }) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={m.keylo_platform_accounts_page()}
        description={m.keylo_platform_accounts_description()}
        actions={
          <Button variant="outline" disabled={disabled} onClick={refresh}>
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
        }
      />
    </ListPanelToolbar>
  )
}

function PlatformAccountsContent() {
  const writer = useBusinessWrite({ type: 'platform' }, 'accounts')
  const [filters, setFilters] = useState<Filters>({})
  const [page, setPage] = useState(1)
  const [detailId, setDetailId] = useState<string>()
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  const params: PlatformAccountParams = {
    page,
    page_size: 20,
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.user_class ? { user_class: filters.user_class } : {}),
  }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'accounts', version, 'list', params],
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.listPlatformAccounts(params, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)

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
        <AccountsHeader
          disabled={query.isFetching || Boolean(seconds)}
          refresh={() => void query.refetch()}
        />
        <AccountFilters
          filters={filters}
          onChange={(next) => {
            setFilters(next)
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
              <AccountList
                accounts={query.data.items}
                onDetail={(id, button) => {
                  trigger.current = button
                  setDetailId(id)
                }}
              />
            ) : (
              <p className="text-muted-foreground py-16 text-center text-sm">
                {m.keylo_platform_accounts_empty()}
              </p>
            )}
            <ListPanelFooter>
              <Pagination
                pagination={query.data.pagination}
                onPageChange={setPage}
                disabled={query.isFetching || Boolean(seconds)}
              />
            </ListPanelFooter>
          </>
        )}
      </ListPanel>
      <PlatformAccountDrawer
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

export function PlatformAccountsPage() {
  usePageTitle(m.keylo_platform_accounts_page())
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
  } = useKeylo()
  const access = getBusinessAccess(bootstrap, session, {
    scope: 'platform',
    permission: 'platform.accounts.read',
  })
  if (access !== 'allowed' || transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return <PlatformAccountsContent key={scopeVersion} />
}
