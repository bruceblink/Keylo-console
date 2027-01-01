import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

import { BusinessWriteNotice } from './business-write'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import { ErrorNotice } from './feedback'
import { ListEmptyState, ListPanel, ListPanelFooter } from './list-panel'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { CreateCertificateProfileDialog } from './platform-ca-create-dialog'
import { PlatformCaDirectoryHeader } from './platform-ca-directory-header'
import { usePlatformCaDirectory } from './platform-ca-directory-state'
import { PlatformCertificateProfileDrawer } from './platform-certificate-profile-activation'
import {
  certificateProfileStatusSchema,
  type CertificateProfileStatus,
  type PlatformCertificateProfile,
} from './platform-certificate-profile-contracts'
import { certificateProfileStatusLabels } from './platform-certificate-profile-labels'
import { CertificateProfileTable } from './platform-certificate-profile-table'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificates/profiles'

function PlatformCertificateProfilesContent() {
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.private_ca.profiles.read') &&
    session.platform_permissions.includes('platform.private_ca.profiles.write')
  const creatable =
    writable && session?.platform_permissions.includes('platform.private_ca.trust_domains.read')
  const directory = usePlatformCaDirectory<CertificateProfileStatus, PlatformCertificateProfile>({
    resource: 'certificate-profiles',
    path,
    createResource: 'certificate-profile-create',
    changeResource: 'certificate-profile-activation',
    list: (params, signal) => keyloClient.listPlatformCertificateProfiles(params, signal),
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
            title={m.keylo_certificate_profiles_page()}
            description={m.keylo_certificate_profiles_description()}
            refreshing={refreshing}
            onRefresh={() => void query.refetch()}
            createLabel={m.keylo_certificate_profiles_create()}
            onCreate={creatable ? openCreate : undefined}
            createBlocked={createWriter.blocked}
          />
        }
      >
        {!creating && <BusinessWriteNotice writer={createWriter} />}
        <DirectoryListFilter<CertificateProfileStatus>
          key={filterKey}
          label={m.keylo_certificate_profiles_search()}
          value={{ q, status }}
          options={certificateProfileStatusSchema.options.map((value) => ({
            value,
            label: certificateProfileStatusLabels[value](),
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
              <CertificateProfileTable items={query.data.items} onDetail={openDetail} />
            ) : (
              <ListEmptyState>{m.keylo_certificate_profiles_empty()}</ListEmptyState>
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
        <CreateCertificateProfileDialog
          writer={createWriter}
          onCreated={created}
          onClose={closeCreate}
        />
      )}
      <PlatformCertificateProfileDrawer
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

export function PlatformCertificateProfilesPage() {
  usePageTitle(m.keylo_certificate_profiles_page())
  const { scopeVersion, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  if (transitioning || logoutUncertain || organizationUncertain) {
    return null
  }
  return <PlatformCertificateProfilesContent key={scopeVersion} />
}
