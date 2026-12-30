import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Power, RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { ApplicationOidcWizard } from './application-oidc-wizard'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import type {
  Application,
  ApplicationDetail,
  ApplicationIntent,
} from './organization-application-contracts'
import { applicationKindLabels, applicationStatusLabels } from './organization-application-labels'
import { useKeylo } from './store'

export type ApplicationVersion = { data: ApplicationDetail; etag: string }

export function ApplicationFacts({ application }: { application: ApplicationDetail }) {
  const rows = [
    [m.keylo_applications_name(), application.name],
    [m.keylo_applications_slug(), application.slug],
    [m.keylo_applications_kind(), applicationKindLabels[application.kind]()],
    [m.keylo_applications_status(), applicationStatusLabels[application.status]()],
    [m.keylo_applications_description_field(), application.description],
    [m.keylo_applications_email(), application.contact_email],
    [m.keylo_applications_url(), application.api_base_url],
  ]
  return (
    <dl className="grid min-w-0 gap-3 text-sm @sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="grid min-w-0 gap-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium wrap-anywhere">{value ?? m.keylo_applications_none()}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ApplicationDetailDrawer({
  organizationId,
  id,
  summary,
  blocked,
  onClose,
  onEdit,
  onStatus,
  notice,
}: {
  organizationId: string
  id: string
  summary?: Application
  blocked: boolean
  onClose: () => void
  onEdit: (version: ApplicationVersion) => void
  onStatus: (version: ApplicationVersion, status: ApplicationIntent) => void
  notice: ReactNode
}) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const allowed = can('organization.applications.read')
  const detailAllowed = allowed && can('organization.applications.write')
  const [oidcOpen, setOidcOpen] = useState(false)
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'application', id, version],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.getOrganizationApplication(organizationId, id, signal),
        handleError,
      ),
    enabled: detailAllowed,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (!allowed) {
    return null
  }
  const current = query.isError ? undefined : query.data
  return (
    <>
      <DetailDrawerShell
        open
        title={m.keylo_applications_detail()}
        description={m.keylo_applications_description()}
        onOpenChange={(open) => {
          if (!open) {
            onClose()
          }
        }}
        footer={
          <Button
            variant="outline"
            disabled={query.isFetching || Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
        }
      >
        <div className="@container grid min-w-0 gap-4">
          {notice}
          {detailAllowed && query.isPending && <p role="status">{m.keylo_loading()}</p>}
          {!detailAllowed && summary && <p className="font-medium">{summary.name}</p>}
          {!detailAllowed &&
            summary &&
            summary.status !== 'archived' &&
            can('organization.oidc_clients.read') && (
              <Button variant="outline" onClick={() => setOidcOpen(true)}>
                {m.keylo_oidc_wizard()}
              </Button>
            )}
          <ErrorNotice error={query.error} seconds={seconds} />
          {current && (
            <>
              <ApplicationFacts application={current.data} />
              {current.data.status !== 'archived' && can('organization.oidc_clients.read') && (
                <Button variant="outline" onClick={() => setOidcOpen(true)}>
                  {m.keylo_oidc_wizard()}
                </Button>
              )}
              {current.data.status === 'archived' ? (
                <p>{m.keylo_applications_archived_hint()}</p>
              ) : (
                can('organization.applications.write') && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" disabled={blocked} onClick={() => onEdit(current)}>
                      <Pencil aria-hidden="true" />
                      {m.keylo_applications_edit()}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={blocked}
                      onClick={() =>
                        onStatus(current, current.data.status === 'active' ? 'disabled' : 'active')
                      }
                    >
                      <Power aria-hidden="true" />
                      {current.data.status === 'active'
                        ? m.keylo_applications_disable()
                        : m.keylo_applications_enable()}
                    </Button>
                  </div>
                )
              )}
            </>
          )}
        </div>
      </DetailDrawerShell>
      {oidcOpen && can('organization.oidc_clients.read') && (
        <ApplicationOidcWizard
          organizationId={organizationId}
          applicationId={id}
          onClose={() => setOidcOpen(false)}
        />
      )}
    </>
  )
}
