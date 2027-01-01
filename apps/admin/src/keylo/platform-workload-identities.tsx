import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Eye } from 'lucide-react'
import { type ReactNode } from 'react'

import { BusinessWriteNotice } from './business-write'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import { ErrorNotice } from './feedback'
import {
  ListBody,
  ListCell,
  ListHead,
  ListEmptyState,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { PlatformCaDirectoryHeader } from './platform-ca-directory-header'
import { usePlatformCaDirectory } from './platform-ca-directory-state'
import { CreateWorkloadIdentityDialog } from './platform-workload-create-dialog'
import {
  workloadIdentityStatusSchema,
  type PlatformWorkloadIdentity,
  type WorkloadIdentityStatus,
} from './platform-workload-identity-contracts'
import {
  workloadIdentityStatusLabels as statuses,
  workloadPrincipalTypeLabels as principalTypes,
} from './platform-workload-identity-labels'
import { PlatformWorkloadIdentityDrawer } from './platform-workload-identity-status'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificates/workload-identities'
type DetailHandler = (id: string, trigger: HTMLButtonElement) => void

function BindingLink({ id, onDetail }: { id: string; onDetail?: DetailHandler }) {
  return onDetail ? (
    <Button
      type="button"
      variant="ghost"
      className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
      aria-label={m.keylo_workload_identities_view({ id })}
      onClick={(event) => onDetail(id, event.currentTarget)}
    >
      <span className="min-w-0 font-mono wrap-anywhere">{id}</span>
      <Eye aria-hidden="true" className="size-3.5 shrink-0" />
    </Button>
  ) : (
    <span className="font-mono wrap-anywhere">{id}</span>
  )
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

function WorkloadIdentityTable({
  items,
  onDetail,
}: {
  items: PlatformWorkloadIdentity[]
  onDetail?: DetailHandler
}) {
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
              <BindingLink id={item.id} onDetail={onDetail} />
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

function WorkloadIdentityList({
  items,
  onDetail,
}: {
  items: PlatformWorkloadIdentity[]
  onDetail?: DetailHandler
}) {
  return (
    <>
      <div className="hidden @min-[56rem]/list-panel:block">
        <WorkloadIdentityTable items={items} onDetail={onDetail} />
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
                <BindingLink id={item.id} onDetail={onDetail} />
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

function PlatformWorkloadIdentitiesContent() {
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.workload_identities.read') &&
    session.platform_permissions.includes('platform.workload_identities.write')
  const creatable =
    writable && session?.platform_permissions.includes('platform.private_ca.trust_domains.read')
  const directory = usePlatformCaDirectory<WorkloadIdentityStatus, PlatformWorkloadIdentity>({
    resource: 'workload-identities',
    path,
    createResource: 'workload-identity-create',
    changeResource: 'workload-identity-status',
    list: (params, signal) => keyloClient.listPlatformWorkloadIdentities(params, signal),
  })
  const {
    writer,
    createWriter,
    detailId,
    creating,
    filterKey,
    q,
    status,
    query,
    seconds,
    refreshing,
    operationTarget,
    setOperationTarget,
    setPage,
    closeDetail,
    openDetail,
    openCreate,
    closeCreate,
    filter,
    created,
  } = directory

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {!detailId && <BusinessWriteNotice writer={writer} />}
      <ListPanel fill>
        <PlatformCaDirectoryHeader
          title={m.keylo_workload_identities_page()}
          description={m.keylo_workload_identities_description()}
          refreshing={refreshing}
          onRefresh={() => void query.refetch()}
          createLabel={m.keylo_workload_identities_create()}
          onCreate={creatable ? openCreate : undefined}
          createBlocked={createWriter.blocked}
        />
        {!creating && <BusinessWriteNotice writer={createWriter} />}
        <DirectoryListFilter<WorkloadIdentityStatus>
          key={filterKey}
          label={m.keylo_workload_identities_search()}
          value={{ q, status }}
          options={workloadIdentityStatusSchema.options.map((value) => ({
            value,
            label: statuses[value](),
          }))}
          onApply={filter}
        />
        {query.isPending ? (
          <PageLoading />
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
              <WorkloadIdentityList
                items={query.data.items}
                onDetail={writable ? openDetail : undefined}
              />
            ) : (
              <ListEmptyState>{m.keylo_workload_identities_empty()}</ListEmptyState>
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
      {creating && creatable && (
        <CreateWorkloadIdentityDialog
          writer={createWriter}
          onCreated={created}
          onClose={closeCreate}
        />
      )}
      <PlatformWorkloadIdentityDrawer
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

export function PlatformWorkloadIdentitiesPage() {
  usePageTitle(m.keylo_workload_identities_page())
  const { scopeVersion, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  if (transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return <PlatformWorkloadIdentitiesContent key={scopeVersion} />
}
