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
  certificateProfileStatusSchema,
  type PlatformCertificateProfile,
  type CertificateProfileStatus,
} from './platform-certificate-profile-contracts'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificate-profiles'
const statuses: Record<CertificateProfileStatus, () => string> = {
  active: m.keylo_profile_enabled,
  draft: m.keylo_certificate_profiles_draft,
  revoked: m.keylo_certificates_revoked,
  retired: m.keylo_trust_domains_retired,
}

const profileTypes: Record<PlatformCertificateProfile['profile_type'], () => string> = {
  server: m.keylo_certificate_profiles_server,
  client: m.keylo_certificate_profiles_client,
  machine: m.keylo_certificate_profiles_machine,
  intermediate: m.keylo_certificate_profiles_intermediate,
}

function CertificateProfileTable({ items }: { items: PlatformCertificateProfile[] }) {
  return (
    <ListTable label={m.keylo_certificate_profiles_page()}>
      <ListHeader>
        <ListRow>
          <ListHead scope="col">{m.keylo_certificate_profiles_name()}</ListHead>
          <ListHead scope="col">{m.keylo_certificates_domain()}</ListHead>
          <ListHead scope="col">{m.keylo_certificate_profiles_version()}</ListHead>
          <ListHead scope="col">{m.keylo_certificate_profiles_type()}</ListHead>
          <ListHead scope="col">{m.keylo_member_status()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal">{item.name}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell className="tabular-nums">{item.version}</ListCell>
            <ListCell>{profileTypes[item.profile_type]()}</ListCell>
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

export function PlatformCertificateProfilesPage() {
  usePageTitle(m.keylo_certificate_profiles_page())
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

  return (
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
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <label htmlFor="platform-certificate-profile-status">{m.keylo_member_status()}</label>
        <select
          id="platform-certificate-profile-status"
          className="border-input bg-background h-8 rounded-md border px-3 text-sm"
          value={status ?? ''}
          onChange={(event) => {
            setStatus(
              certificateProfileStatusSchema.optional().parse(event.target.value || undefined),
            )
            setPage(1)
          }}
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {certificateProfileStatusSchema.options.map((value) => (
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
            <CertificateProfileTable items={query.data.items} />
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
  )
}
