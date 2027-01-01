import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { type ReactNode } from 'react'

import { currentBusinessScope, resourcesEnabled } from './business-access'
import { type Workbench } from './business-contracts'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { PageLink } from './navigation'
import { AuditDashboard } from './organization-dashboard'
import { PageLoading } from './page-loading'
import { PublishedAnnouncementCard } from './published-announcement'
import { useKeylo } from './store'

function activityLabel(action: Workbench['recent_activity'][number]['action']) {
  switch (action) {
    case 'account.enable':
      return m.keylo_account_action_enable()
    case 'account.disable':
      return m.keylo_account_action_disable()
    case 'account.profile.replace':
      return m.keylo_profile_action()
    case 'identity_source.enable':
      return m.keylo_identity_sources_action_enable()
    case 'identity_source.disable':
      return m.keylo_identity_sources_action_disable()
    case 'identity_source.create':
      return m.keylo_identity_sources_action_create()
    case 'identity_source.replace':
      return m.keylo_identity_sources_action_replace()
    case 'certificate.revoke':
      return m.keylo_certificates_action_revoke()
    case 'certificate.renewal_recover':
      return m.keylo_certificates_action_renewal_recover()
    case 'trust_domain.disable':
      return m.keylo_trust_domains_action_disable()
    case 'trust_domain.create':
      return m.keylo_trust_domains_action_create()
    case 'certificate_profile.activate':
      return m.keylo_certificate_profiles_action_activate()
    case 'certificate_profile.create':
      return m.keylo_certificate_profiles_action_create()
    case 'workload_identity.create':
      return m.keylo_workload_identities_action_create()
    case 'workload_identity.disable':
      return m.keylo_workload_identities_action_disable()
    case 'workload_identity.revoke':
      return m.keylo_workload_identities_action_revoke()
    case 'dictionary.create':
      return m.keylo_workbench_action_dictionary_create()
    case 'dictionary.replace':
      return m.keylo_workbench_action_dictionary_replace()
    case 'dictionary.delete':
      return m.keylo_workbench_action_dictionary_delete()
    case 'parameter.replace':
      return m.keylo_workbench_action_parameter_replace()
    case 'parameter.reset':
      return m.keylo_workbench_action_parameter_reset()
    case 'announcement.create':
      return m.keylo_workbench_action_announcement_create()
    case 'announcement.replace':
      return m.keylo_workbench_action_announcement_replace()
    case 'announcement.publish':
      return m.keylo_workbench_action_announcement_publish()
    case 'announcement.withdraw':
      return m.keylo_workbench_action_announcement_withdraw()
    case 'announcement.reopen':
      return m.keylo_workbench_action_announcement_reopen()
    case 'announcement.archive':
      return m.keylo_workbench_action_announcement_archive()
    case 'member.roles.replace':
      return m.keylo_audit_action_roles()
    case 'role.create':
      return m.keylo_audit_action_create_role()
    case 'role.replace':
      return m.keylo_audit_action_edit_role()
    case 'role.disable':
      return m.keylo_audit_action_disable_role()
    case 'role.enable':
      return m.keylo_audit_action_enable_role()
    case 'department.create':
      return m.keylo_department_action_create()
    case 'department.replace':
      return m.keylo_department_action_edit()
    case 'department.disable':
      return m.keylo_department_action_disable()
    case 'department.enable':
      return m.keylo_department_action_enable()
    case 'invitation.create':
      return m.keylo_audit_action_invite()
  }
}

function WorkbenchContent({ data, children }: { data: Workbench; children: ReactNode }) {
  const { session } = useKeylo()
  const audit =
    data.scope === 'organization'
      ? session?.permissions.includes('organization.audit.read')
      : session?.platform_permissions.includes('platform.audit.read')
  const auditPath = data.scope === 'organization' ? '/audit' : '/audit/platform'
  const counts = [
    [
      'members',
      m.keylo_workbench_members(),
      data.scope === 'organization' ? data.counts.members : undefined,
    ],
    ['dictionaries', m.keylo_workbench_dictionaries(), data.counts.dictionaries],
    ['parameters', m.keylo_workbench_parameters(), data.counts.parameters],
    ['announcements', m.keylo_workbench_announcements(), data.counts.announcements],
  ] as const
  return (
    <>
      {data.scope === 'platform' && (
        <p className="text-muted-foreground text-sm">{m.keylo_scope_platform()}</p>
      )}
      {data.welcome_message && (
        <p className="bg-muted/50 rounded-lg px-4 py-3 text-sm wrap-anywhere whitespace-pre-wrap">
          {data.welcome_message}
        </p>
      )}
      {counts.some(([, , count]) => count !== undefined) && (
        <section className="grid gap-3">
          <h3 className="text-base font-semibold tracking-tight">{m.keylo_workbench_counts()}</h3>
          <dl className="content-indent grid grid-cols-2 gap-3 lg:grid-cols-4">
            {counts.map(
              ([key, label, count]) =>
                count !== undefined && (
                  <div key={key} className="bg-card grid min-w-0 gap-1 rounded-xl border p-4">
                    <dt className="text-muted-foreground text-sm">{label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{count}</dd>
                  </div>
                ),
            )}
          </dl>
        </section>
      )}
      {children}
      <div className="grid min-w-0 gap-4 border-t pt-4 @3xl/content:grid-cols-2">
        <section className="grid min-w-0 content-start gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold tracking-tight">
              <PageLink
                href="/inbox/announcements"
                className="hover:text-primary rounded-sm underline-offset-4 hover:underline"
              >
                {m.keylo_workbench_announcements()}
              </PageLink>
            </h3>
          </div>
          {data.announcements.length ? (
            <div className="content-indent grid gap-3 sm:grid-cols-2">
              {data.announcements.map((item) => (
                <PublishedAnnouncementCard key={`${item.scope}:${item.id}`} announcement={item} />
              ))}
            </div>
          ) : (
            <p className="content-indent text-muted-foreground text-sm">
              {m.keylo_published_empty()}
            </p>
          )}
        </section>
        {data.show_activity && (
          <section className="grid min-w-0 content-start gap-2">
            <h3 className="text-base font-semibold tracking-tight">
              {m.keylo_workbench_activity()}
            </h3>
            {data.recent_activity.length ? (
              <div className="content-indent">
                <ul className="divide-y rounded-xl border">
                  {data.recent_activity.map((item) => (
                    <li key={item.id} className="grid gap-1 p-3 text-sm">
                      <span className="font-medium">{activityLabel(item.action)}</span>
                      <span className="text-muted-foreground wrap-anywhere tabular-nums">
                        {formatDateTime(item.occurred_at)} · {item.target_id}
                      </span>
                      {audit ? (
                        <PageLink
                          href={`${auditPath}?operation_id=${encodeURIComponent(item.operation_id)}`}
                          className="text-primary w-fit wrap-anywhere underline"
                        >
                          {item.operation_id}
                        </PageLink>
                      ) : (
                        <span className="wrap-anywhere tabular-nums">{item.operation_id}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="content-indent text-muted-foreground text-sm">
                {m.keylo_workbench_no_activity()}
              </p>
            )}
          </section>
        )}
      </div>
    </>
  )
}

export function WorkbenchPanel() {
  const {
    bootstrap,
    session,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const scope = currentBusinessScope(session)
  const organizationId = scope.type === 'organization' ? scope.organizationId : ''
  const enabled =
    Boolean(session) &&
    resourcesEnabled(bootstrap) &&
    !transitioning &&
    !logoutUncertain &&
    !organizationUncertain &&
    !deniedPaths.includes('/dashboard')
  const query = useQuery({
    queryKey: ['keylo', 'workbench', scope.type, organizationId, scopeVersion],
    queryFn: ({ signal }) =>
      readBusinessScope<Workbench>(
        () =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationWorkbench(organizationId, signal)
            : keyloClient.getWorkbench(signal),
        scopeVersion,
        '/dashboard',
      ),
    enabled,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="sr-only">{m.keylo_workbench_page()}</h2>
      {!enabled ? (
        <p role="status" className="text-muted-foreground text-sm">
          {resourcesEnabled(bootstrap) ? m.keylo_session_unknown() : m.keylo_workbench_disabled()}
        </p>
      ) : (
        <>
          {query.isPending && <PageLoading compact />}
          {query.isError && (
            <div className="grid justify-items-start gap-3">
              <ErrorNotice error={query.error} seconds={seconds} />
              <Button
                variant="outline"
                disabled={Boolean(seconds)}
                onClick={() => void query.refetch()}
              >
                {m.keylo_retry()}
              </Button>
            </div>
          )}
          {!query.isError && query.data ? (
            <WorkbenchContent data={query.data}>
              <AuditDashboard />
            </WorkbenchContent>
          ) : (
            <AuditDashboard />
          )}
        </>
      )}
    </section>
  )
}
