import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { readBusinessScope } from './business-read'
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
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/trust-domains'
const statuses: Record<TrustDomainStatus, () => string> = {
  active: m.keylo_profile_enabled,
  disabled: m.keylo_member_disabled,
  retired: m.keylo_trust_domains_retired,
}

function TrustDomainTable({ items }: { items: PlatformTrustDomain[] }) {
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
            <ListCell className="font-medium wrap-anywhere whitespace-normal">{item.name}</ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'active' ? 'success' : 'neutral'}>
                {statuses[item.status]()}
              </ListStatus>
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

export function PlatformTrustDomainsPage() {
  usePageTitle(m.keylo_trust_domains_page())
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

  return (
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
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <label htmlFor="platform-trust-domain-status">{m.keylo_member_status()}</label>
        <select
          id="platform-trust-domain-status"
          className="border-input bg-background h-8 rounded-md border px-3 text-sm"
          value={status ?? ''}
          onChange={(event) => {
            setStatus(trustDomainStatusSchema.optional().parse(event.target.value || undefined))
            setPage(1)
          }}
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {trustDomainStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {statuses[value]()}
            </option>
          ))}
        </select>
      </div>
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
            <TrustDomainTable items={query.data.items} />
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
  )
}
