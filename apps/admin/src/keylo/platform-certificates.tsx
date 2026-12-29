import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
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
  certificateStatusSchema,
  type CertificateStatus,
  type PlatformCertificate,
} from './platform-certificate-contracts'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const path = '/platform/certificates'
const statuses: Record<CertificateStatus, () => string> = {
  issued: m.keylo_certificates_issued,
  revoked: m.keylo_certificates_revoked,
  expired: m.keylo_certificates_expired,
  superseded: m.keylo_certificates_superseded,
}

function CertificateTable({ items }: { items: PlatformCertificate[] }) {
  return (
    <ListTable label={m.keylo_certificates_page()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_certificates_serial()}</ListHead>
          <ListHead>{m.keylo_certificates_subject()}</ListHead>
          <ListHead>{m.keylo_certificates_domain()}</ListHead>
          <ListHead>{m.keylo_member_status()}</ListHead>
          <ListHead>{m.keylo_certificates_validity()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal tabular-nums">
              {item.serial_number}
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.subject}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'revoked' ? 'destructive' : 'neutral'}>
                {statuses[item.status]()}
              </ListStatus>
            </ListCell>
            <ListCell className="tabular-nums">
              <time dateTime={item.not_before}>{formatDateTime(item.not_before, 'UTC')}</time>
              <span aria-hidden="true"> – </span>
              <time dateTime={item.not_after}>{formatDateTime(item.not_after, 'UTC')}</time>
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

export function PlatformCertificatesPage() {
  usePageTitle(m.keylo_certificates_page())
  const version = useKeylo((state) => state.scopeVersion)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<CertificateStatus>()
  const params = { page, page_size: 20, status }
  const query = useQuery({
    queryKey: ['keylo', 'platform', 'certificates', version, params],
    queryFn: ({ signal }) =>
      readBusinessScope(() => keyloClient.listPlatformCertificates(params, signal), version, path),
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
          title={m.keylo_certificates_page()}
          description={m.keylo_certificates_description()}
          actions={
            <Button variant="outline" disabled={refreshing} onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
          }
        />
      </ListPanelToolbar>
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <label htmlFor="platform-certificate-status">{m.keylo_member_status()}</label>
        <select
          id="platform-certificate-status"
          className="border-input bg-background h-8 rounded-md border px-3 text-sm"
          value={status ?? ''}
          onChange={(event) => {
            setStatus(certificateStatusSchema.optional().parse(event.target.value || undefined))
            setPage(1)
          }}
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {certificateStatusSchema.options.map((value) => (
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
            <CertificateTable items={query.data.items} />
          ) : (
            <p className="text-muted-foreground py-16 text-center text-sm">
              {m.keylo_certificates_empty()}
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
