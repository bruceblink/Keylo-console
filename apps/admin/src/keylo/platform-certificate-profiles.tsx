import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { readBusinessScope } from './business-read'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListPanel, ListPanelFooter, ListPanelToolbar } from './list-panel'
import { PageHeader, Pagination } from './org-ui'
import { PlatformCertificateProfileDrawer } from './platform-certificate-profile-activation'
import {
  certificateProfileStatusSchema,
  type CertificateProfileStatus,
} from './platform-certificate-profile-contracts'
import { certificateProfileStatusLabels } from './platform-certificate-profile-labels'
import { CertificateProfileTable } from './platform-certificate-profile-table'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificate-profiles'

function CertificateProfileFilters({
  status,
  onChange,
}: {
  status?: CertificateProfileStatus
  onChange: (status: CertificateProfileStatus | undefined) => void
}) {
  return (
    <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
      <label htmlFor="platform-certificate-profile-status">{m.keylo_member_status()}</label>
      <select
        id="platform-certificate-profile-status"
        className="border-input bg-background h-8 rounded-md border px-3 text-sm"
        value={status ?? ''}
        onChange={(event) =>
          onChange(certificateProfileStatusSchema.optional().parse(event.target.value || undefined))
        }
      >
        <option value="">{m.keylo_platform_accounts_all()}</option>
        {certificateProfileStatusSchema.options.map((value) => (
          <option key={value} value={value}>
            {certificateProfileStatusLabels[value]()}
          </option>
        ))}
      </select>
    </div>
  )
}

function PlatformCertificateProfilesContent() {
  const writer = useBusinessWrite({ type: 'platform' }, 'certificate-profile-activation')
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.private_ca.profiles.read') &&
    session.platform_permissions.includes('platform.private_ca.profiles.write')
  const [detailId, setDetailId] = useState<string>()
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<CertificateProfileStatus>()
  const params = { page, page_size: 20, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'certificate-profiles', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.listPlatformCertificateProfiles(params, signal),
        version,
        path,
      ),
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
            title={m.keylo_certificate_profiles_page()}
            description={m.keylo_certificate_profiles_description()}
            actions={
              <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
                <RefreshCw aria-hidden="true" />
                {m.keylo_data_refresh()}
              </Button>
            }
          />
        </ListPanelToolbar>
        <CertificateProfileFilters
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
              <CertificateProfileTable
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
                {m.keylo_certificate_profiles_empty()}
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
