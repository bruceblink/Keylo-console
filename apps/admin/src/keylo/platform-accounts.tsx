import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, Power, RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { getBusinessAccess } from './business-access'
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
  ListTable,
} from './list-panel'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import {
  platformAccountParamsSchema,
  type PlatformAccount,
  type PlatformAccountParams,
} from './platform-account-contracts'
import { AccountStatus, accountClassLabel, PlatformAccountDrawer } from './platform-accounts-detail'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type Filters = Pick<PlatformAccountParams, 'q' | 'status' | 'user_class'>

function AccountFilterOptions({
  filters,
  apply,
}: {
  filters: Filters
  apply: (filters: Filters) => void
}) {
  return (
    <>
      <div className="grid min-w-0 flex-1 basis-28 gap-1">
        <label htmlFor="platform-account-class" className="text-muted-foreground text-xs">
          {m.keylo_platform_accounts_class()}
        </label>
        <ListFilterSelect
          id="platform-account-class"
          className="w-full"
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
        </ListFilterSelect>
      </div>
      <div className="grid min-w-0 flex-1 basis-28 gap-1">
        <label htmlFor="platform-account-status" className="text-muted-foreground text-xs">
          {m.keylo_platform_accounts_status()}
        </label>
        <ListFilterSelect
          id="platform-account-status"
          className="w-full"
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
        </ListFilterSelect>
      </div>
    </>
  )
}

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
      onSubmit={(event) => {
        event.preventDefault()
        apply(filters)
      }}
    >
      <ListFilterBar
        wideActions
        actions={
          <>
            <Button type="submit" className="h-9 pointer-coarse:h-11">
              {m.keylo_applications_query()}
            </Button>
            {Boolean(search || filters.q || filters.status || filters.user_class) && (
              <Button
                type="button"
                variant="ghost"
                className="h-9 pointer-coarse:h-11"
                onClick={() => {
                  setSearch('')
                  setInvalidSearch(false)
                  onChange({})
                }}
              >
                {m.keylo_platform_accounts_reset()}
              </Button>
            )}
          </>
        }
      >
        <label htmlFor="platform-account-search" className="sr-only">
          {m.keylo_platform_accounts_search()}
        </label>
        <Input
          id="platform-account-search"
          type="search"
          className="h-9 min-w-0 flex-1 basis-full pointer-coarse:h-11"
          value={search}
          placeholder={m.keylo_platform_accounts_search_placeholder()}
          aria-invalid={invalidSearch}
          aria-describedby={invalidSearch ? 'platform-account-search-error' : undefined}
          onChange={(event) => {
            setSearch(event.target.value)
            setInvalidSearch(false)
          }}
        />
        <AccountFilterOptions filters={filters} apply={apply} />
        {invalidSearch && (
          <p
            id="platform-account-search-error"
            role="alert"
            className="text-destructive w-full text-sm"
          >
            {m.keylo_platform_accounts_search_invalid()}
          </p>
        )}
      </ListFilterBar>
    </form>
  )
}

function AccountList({
  accounts,
  onDetail,
  blocked,
}: {
  accounts: PlatformAccount[]
  onDetail: (id: string, trigger: HTMLButtonElement, status?: PlatformAccount['status']) => void
  blocked: boolean
}) {
  const session = useKeylo((state) => state.session)
  const writable = session?.platform_permissions.includes('platform.accounts.write')
  return (
    <ListTable label={m.keylo_platform_accounts_page()} compact="accounts">
      <ListHeader>
        <ListRow>
          <ListHead className="min-w-24">{m.keylo_platform_accounts_name()}</ListHead>
          <ListHead>{m.keylo_platform_accounts_class()}</ListHead>
          <ListHead aria-label={m.keylo_platform_accounts_status()}>
            <span className="@max-[36rem]/list-panel:hidden">
              {m.keylo_platform_accounts_status()}
            </span>
            <span className="hidden @max-[36rem]/list-panel:inline" aria-hidden="true">
              {m.business_status()}
            </span>
          </ListHead>
          {writable && <ListHead isAction>{m.keylo_member_actions()}</ListHead>}
        </ListRow>
      </ListHeader>
      <ListBody>
        {accounts.map((account) => (
          <ListRow key={account.id}>
            <ListCell className="min-w-24 font-medium wrap-anywhere whitespace-normal">
              <Button
                type="button"
                variant="ghost"
                className="text-primary h-auto max-w-full justify-center px-0 text-center wrap-anywhere whitespace-normal hover:underline"
                aria-label={m.keylo_platform_accounts_view({ name: account.name })}
                onClick={(event) => onDetail(account.id, event.currentTarget)}
              >
                <span className="min-w-0 wrap-anywhere">{account.name}</span>
                <Eye
                  aria-hidden="true"
                  className="size-3.5 shrink-0 @max-[36rem]/list-panel:hidden"
                />
              </Button>
            </ListCell>
            <ListCell>{accountClassLabel(account.user_class)}</ListCell>
            <ListCell>
              <AccountStatus status={account.status} />
            </ListCell>
            {writable && (
              <ListCell isAction>
                {((account.id !== session?.user.id || account.status !== 'active') && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 @max-[36rem]/list-panel:size-11 @max-[36rem]/list-panel:p-0 pointer-coarse:h-11"
                    disabled={blocked}
                    aria-label={`${account.status === 'active' ? m.keylo_platform_accounts_disable() : m.keylo_platform_accounts_enable()} ${account.name}`}
                    onClick={(event) =>
                      onDetail(
                        account.id,
                        event.currentTarget,
                        account.status === 'active' ? 'disabled' : 'active',
                      )
                    }
                  >
                    <Power aria-hidden="true" className="hidden @max-[36rem]/list-panel:block" />
                    <span className="@max-[36rem]/list-panel:sr-only">
                      {account.status === 'active'
                        ? m.keylo_platform_accounts_disable()
                        : m.keylo_platform_accounts_enable()}
                    </span>
                  </Button>
                )) || <span className="text-muted-foreground">—</span>}
              </ListCell>
            )}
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
  const [requestedStatus, setRequestedStatus] = useState<PlatformAccount['status']>()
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
    setRequestedStatus(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {!detailId && <BusinessWriteNotice writer={writer} />}
      <ListPanel
        fill
        header={
          <AccountsHeader
            disabled={query.isFetching || Boolean(seconds)}
            refresh={() => void query.refetch()}
          />
        }
      >
        <AccountFilters
          filters={filters}
          onChange={(next) => {
            setFilters(next)
            setPage(1)
          }}
        />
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
              <AccountList
                accounts={query.data.items}
                blocked={writer.blocked || writer.feedback.busy}
                onDetail={(id, button, status) => {
                  trigger.current = button
                  setRequestedStatus(status)
                  setDetailId(id)
                }}
              />
            ) : (
              <ListEmptyState>{m.keylo_platform_accounts_empty()}</ListEmptyState>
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
        requestedStatus={requestedStatus}
        onConsumeStatus={() => setRequestedStatus(undefined)}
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
