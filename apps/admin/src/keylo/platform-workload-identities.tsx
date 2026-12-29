import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'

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
  workloadIdentityStatusSchema,
  type PlatformWorkloadIdentity,
  type WorkloadIdentityStatus,
} from './platform-workload-identity-contracts'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/workload-identities'
const statuses: Record<WorkloadIdentityStatus, () => string> = {
  active: m.keylo_profile_enabled,
  revoked: m.keylo_certificates_revoked,
  disabled: m.keylo_platform_accounts_disabled,
}
const principalTypes: Record<PlatformWorkloadIdentity['principal_type'], () => string> = {
  device: m.keylo_workload_identities_device,
  service: m.keylo_workload_identities_service,
}

function BindingStatus({ status }: { status: WorkloadIdentityStatus }) {
  return (
    <ListStatus tone={status === 'revoked' ? 'destructive' : 'neutral'}>
      {statuses[status]()}
    </ListStatus>
  )
}

function BindingValidity({ item }: { item: PlatformWorkloadIdentity }) {
  return (
    <span className="tabular-nums">
      <time dateTime={item.not_before}>{formatDateTime(item.not_before, 'UTC')}</time>
      <span aria-hidden="true"> – </span>
      <time dateTime={item.not_after}>{formatDateTime(item.not_after, 'UTC')}</time>
    </span>
  )
}

function WorkloadIdentityTable({ items }: { items: PlatformWorkloadIdentity[] }) {
  return (
    <ListTable label={m.keylo_workload_identities_page()}>
      <ListHeader>
        <ListRow>
          <ListHead scope="col">{m.keylo_workload_identities_binding_id()}</ListHead>
          <ListHead scope="col">{m.keylo_workload_identities_principal_id()}</ListHead>
          <ListHead scope="col">{m.keylo_workload_identities_type()}</ListHead>
          <ListHead scope="col">{m.keylo_certificates_domain()}</ListHead>
          <ListHead scope="col">{m.keylo_workload_identities_path()}</ListHead>
          <ListHead scope="col">{m.keylo_workload_identities_status()}</ListHead>
          <ListHead scope="col">{m.keylo_certificates_validity()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-mono wrap-anywhere whitespace-normal tabular-nums">
              {item.id}
            </ListCell>
            <ListCell className="font-mono wrap-anywhere whitespace-normal tabular-nums">
              {item.principal_id}
            </ListCell>
            <ListCell>{principalTypes[item.principal_type]()}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell className="font-mono wrap-anywhere whitespace-normal">
              {item.workload_path}
            </ListCell>
            <ListCell>
              <BindingStatus status={item.status} />
            </ListCell>
            <ListCell>
              <BindingValidity item={item} />
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function BindingField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0 text-sm wrap-anywhere">{children}</dd>
    </div>
  )
}

function WorkloadIdentityList({ items }: { items: PlatformWorkloadIdentity[] }) {
  return (
    <>
      <div className="hidden @min-[56rem]/list-panel:block">
        <WorkloadIdentityTable items={items} />
      </div>
      <ul
        aria-label={m.keylo_workload_identities_page()}
        className="divide-border divide-y @min-[56rem]/list-panel:hidden"
      >
        {items.map((item) => (
          <li key={item.id} className="min-w-0 px-4 py-3">
            <dl className="grid gap-2">
              <BindingField label={m.keylo_workload_identities_principal_id()}>
                <span className="font-mono font-medium tabular-nums">{item.principal_id}</span>
              </BindingField>
              <BindingField label={m.keylo_workload_identities_status()}>
                <BindingStatus status={item.status} />
              </BindingField>
              <BindingField label={m.keylo_workload_identities_binding_id()}>
                <span className="font-mono tabular-nums">{item.id}</span>
              </BindingField>
              <BindingField label={m.keylo_workload_identities_type()}>
                {principalTypes[item.principal_type]()}
              </BindingField>
              <BindingField label={m.keylo_certificates_domain()}>{item.trust_domain}</BindingField>
              <BindingField label={m.keylo_workload_identities_path()}>
                <span className="font-mono">{item.workload_path}</span>
              </BindingField>
              <BindingField label={m.keylo_certificates_validity()}>
                <BindingValidity item={item} />
              </BindingField>
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}

export function PlatformWorkloadIdentitiesPage() {
  usePageTitle(m.keylo_workload_identities_page())
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<WorkloadIdentityStatus>()
  const params = { page, page_size: 20, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'workload-identities', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformWorkloadIdentities(params, signal),
        version,
        path,
      ),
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
          title={m.keylo_workload_identities_page()}
          description={m.keylo_workload_identities_description()}
          actions={
            <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
          }
        />
      </ListPanelToolbar>
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <label htmlFor="platform-workload-identity-status">{m.keylo_member_status()}</label>
        <select
          id="platform-workload-identity-status"
          className="border-input bg-background h-8 rounded-md border px-3 text-sm"
          value={status ?? ''}
          onChange={(event) => {
            setStatus(
              workloadIdentityStatusSchema.optional().parse(event.target.value || undefined),
            )
            setPage(1)
          }}
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {workloadIdentityStatusSchema.options.map((value) => (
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
            <WorkloadIdentityList items={query.data.items} />
          ) : (
            <p className="text-muted-foreground py-16 text-center text-sm">
              {m.keylo_workload_identities_empty()}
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
