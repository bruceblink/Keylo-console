import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Eye } from 'lucide-react'

import { BusinessWriteNotice } from './business-write'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import { ErrorNotice } from './feedback'
import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { CreateTrustDomainDialog } from './platform-ca-create-dialog'
import { PlatformCaDirectoryHeader } from './platform-ca-directory-header'
import { usePlatformCaDirectory } from './platform-ca-directory-state'
import {
  trustDomainStatusSchema,
  type PlatformTrustDomain,
  type TrustDomainStatus,
} from './platform-trust-domain-contracts'
import { PlatformTrustDomainDrawer } from './platform-trust-domain-disable'
import { trustDomainStatusLabels } from './platform-trust-domain-labels'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificates/trust-domains'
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
          {onDetail && <ListHead isAction>{m.business_details()}</ListHead>}
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal">{item.name}</ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'active' ? 'success' : 'neutral'}>
                {trustDomainStatusLabels[item.status]()}
              </ListStatus>
            </ListCell>
            {onDetail && (
              <ListCell isAction>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 pointer-coarse:size-11"
                  aria-label={m.keylo_trust_domains_view({ id: item.id })}
                  onClick={(event) => onDetail(item.id, event.currentTarget)}
                >
                  <Eye aria-hidden="true" />
                </Button>
              </ListCell>
            )}
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function PlatformTrustDomainsContent() {
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.private_ca.trust_domains.read') &&
    session.platform_permissions.includes('platform.private_ca.trust_domains.write')
  const directory = usePlatformCaDirectory<TrustDomainStatus, PlatformTrustDomain>({
    resource: 'trust-domains',
    path,
    createResource: 'trust-domain-create',
    changeResource: 'trust-domain-disable',
    list: (params, signal) => keyloClient.listPlatformTrustDomains(params, signal),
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
      <ListPanel
        fill
        header={
          <PlatformCaDirectoryHeader
            title={m.keylo_trust_domains_page()}
            description={m.keylo_trust_domains_description()}
            refreshing={refreshing}
            onRefresh={() => void query.refetch()}
            createLabel={m.keylo_trust_domains_create()}
            onCreate={writable ? openCreate : undefined}
            createBlocked={createWriter.blocked}
          />
        }
      >
        {!creating && <BusinessWriteNotice writer={createWriter} />}
        <DirectoryListFilter<TrustDomainStatus>
          key={filterKey}
          label={m.keylo_trust_domains_search()}
          value={{ q, status }}
          options={trustDomainStatusSchema.options.map((value) => ({
            value,
            label: trustDomainStatusLabels[value](),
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
              <TrustDomainTable items={query.data.items} onDetail={openDetail} />
            ) : (
              <ListEmptyState>{m.keylo_trust_domains_empty()}</ListEmptyState>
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
      {creating && writable && (
        <CreateTrustDomainDialog writer={createWriter} onCreated={created} onClose={closeCreate} />
      )}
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
