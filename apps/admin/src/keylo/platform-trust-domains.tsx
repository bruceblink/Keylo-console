import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Eye, RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { readBusinessScope } from './business-read'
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
  ListStatus,
  ListTable,
} from './list-panel'
import { PageHeader, Pagination } from './org-ui'
import {
  trustDomainStatusSchema,
  type PlatformTrustDomain,
  type TrustDomainStatus,
} from './platform-trust-domain-contracts'
import { PlatformTrustDomainDrawer } from './platform-trust-domain-disable'
import { trustDomainStatusLabels } from './platform-trust-domain-labels'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/trust-domains'
function TrustDomainTable({
  items,
  onDetail,
}: {
  items: PlatformTrustDomain[]
  onDetail?: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <ListTable label={m.keylo_trust_domains_page()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_certificates_domain()}</ListHead>
          <ListHead>{m.keylo_member_status()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal">
              {onDetail ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                  aria-label={m.keylo_trust_domains_view({ id: item.id })}
                  onClick={(event) => onDetail(item.id, event.currentTarget)}
                >
                  <span className="min-w-0 wrap-anywhere">{item.name}</span>
                  <Eye aria-hidden="true" className="size-3.5 shrink-0" />
                </Button>
              ) : (
                item.name
              )}
            </ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'active' ? 'success' : 'neutral'}>
                {trustDomainStatusLabels[item.status]()}
              </ListStatus>
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function TrustDomainFilters({
  status,
  onChange,
}: {
  status?: TrustDomainStatus
  onChange: (status: TrustDomainStatus | undefined) => void
}) {
  return (
    <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
      <label htmlFor="platform-trust-domain-status">{m.keylo_member_status()}</label>
      <select
        id="platform-trust-domain-status"
        className="border-input bg-background h-8 rounded-md border px-3 text-sm"
        value={status ?? ''}
        onChange={(event) =>
          onChange(trustDomainStatusSchema.optional().parse(event.target.value || undefined))
        }
      >
        <option value="">{m.keylo_platform_accounts_all()}</option>
        {trustDomainStatusSchema.options.map((value) => (
          <option key={value} value={value}>
            {trustDomainStatusLabels[value]()}
          </option>
        ))}
      </select>
    </div>
  )
}

function PlatformTrustDomainsContent() {
  const writer = useBusinessWrite({ type: 'platform' }, 'trust-domain-disable')
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.private_ca.trust_domains.read') &&
    session.platform_permissions.includes('platform.private_ca.trust_domains.write')
  const [detailId, setDetailId] = useState<string>()
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<TrustDomainStatus>()
  const params = { page, page_size: 20, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'trust-domains', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(() => keyloClient.listPlatformTrustDomains(params, signal), version, path),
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
            title={m.keylo_trust_domains_page()}
            description={m.keylo_trust_domains_description()}
            actions={
              <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
                <RefreshCw aria-hidden="true" />
                {m.keylo_data_refresh()}
              </Button>
            }
          />
        </ListPanelToolbar>
        <TrustDomainFilters
          status={status}
          onChange={(value) => {
            setStatus(value)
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
              <TrustDomainTable
                items={query.data.items}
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
                {m.keylo_trust_domains_empty()}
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
      <PlatformTrustDomainDrawer
        id={detailId}
        writer={writer}
        operationTarget={operationTarget}
        onClose={closeDetail}
        onSubmitTarget={setOperationTarget}
        onRefreshList={() => void query.refetch()}
      />
    </div>
  )
}

export function PlatformTrustDomainsPage() {
  usePageTitle(m.keylo_trust_domains_page())
  const { scopeVersion, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  if (transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return <PlatformTrustDomainsContent key={scopeVersion} />
}
