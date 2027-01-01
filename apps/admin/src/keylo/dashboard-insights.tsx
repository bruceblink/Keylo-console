import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useQuery } from '@tanstack/react-query'

import { type BusinessScope } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { getConsoleAccess, type ConsolePath } from './console-routes'
import { type DashboardRange } from './dashboard-contracts'
import {
  type DashboardAction,
  type DashboardInsights,
  type DashboardModule,
  type PlatformDashboardInsights,
} from './dashboard-insights-contracts'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { PageLink } from './navigation'
import { PageLoading } from './page-loading'
import { refreshSession } from './session-actions'
import { useKeylo } from './store'

const moduleLabels: Record<DashboardModule, () => string> = {
  accounts: m.keylo_platform_accounts_page,
  approval_workflows: m.keylo_approval_workflow_page,
  approvals: m.keylo_approval_page,
  announcements: m.keylo_workbench_announcements,
  certificates: m.keylo_certificates_page,
  trust_domains: m.keylo_trust_domains_page,
  certificate_profiles: m.keylo_certificate_profiles_page,
  workload_identities: m.keylo_workload_identities_page,
  dictionaries: m.keylo_workbench_dictionaries,
  files: m.keylo_insights_files,
  invitations: m.keylo_insights_invitations,
  identity_sources: m.keylo_identity_sources_page,
  jobs: m.keylo_insights_jobs,
  members: m.keylo_workbench_members,
  parameters: m.keylo_workbench_parameters,
  other: m.keylo_insights_other,
}

const actionLabels: Record<DashboardAction, () => string> = {
  'account.enable': m.keylo_account_action_enable,
  'account.disable': m.keylo_account_action_disable,
  'account.profile.replace': m.keylo_profile_action,
  'identity_source.enable': m.keylo_identity_sources_action_enable,
  'identity_source.disable': m.keylo_identity_sources_action_disable,
  'identity_source.create': m.keylo_identity_sources_action_create,
  'identity_source.replace': m.keylo_identity_sources_action_replace,
  'certificate.revoke': m.keylo_certificates_action_revoke,
  'certificate.renewal_recover': m.keylo_certificates_action_renewal_recover,
  'trust_domain.disable': m.keylo_trust_domains_action_disable,
  'trust_domain.create': m.keylo_trust_domains_action_create,
  'certificate_profile.activate': m.keylo_certificate_profiles_action_activate,
  'certificate_profile.create': m.keylo_certificate_profiles_action_create,
  'workload_identity.disable': m.keylo_workload_identities_action_disable,
  'workload_identity.revoke': m.keylo_workload_identities_action_revoke,
  'workload_identity.create': m.keylo_workload_identities_action_create,
  'approval.workflow.draft': m.keylo_insights_workflow_draft,
  'approval.workflow.publish': m.keylo_insights_workflow_publish,
  'approval.workflow.deactivate': m.keylo_insights_workflow_deactivate,
  'approval.submit': m.keylo_insights_approval_submit,
  'approval.approve': m.keylo_insights_approval_approve,
  'approval.reject': m.keylo_insights_approval_reject,
  'approval.withdraw': m.keylo_insights_approval_withdraw,
  'approval.expire': m.keylo_insights_approval_expire,
  'approval.execute': m.keylo_insights_approval_execute,
  'announcement.create': m.keylo_workbench_action_announcement_create,
  'announcement.replace': m.keylo_workbench_action_announcement_replace,
  'announcement.publish': m.keylo_workbench_action_announcement_publish,
  'announcement.withdraw': m.keylo_workbench_action_announcement_withdraw,
  'announcement.reopen': m.keylo_workbench_action_announcement_reopen,
  'announcement.archive': m.keylo_workbench_action_announcement_archive,
  'dictionary.create': m.keylo_workbench_action_dictionary_create,
  'dictionary.replace': m.keylo_workbench_action_dictionary_replace,
  'dictionary.delete': m.keylo_workbench_action_dictionary_delete,
  'dictionary.import': m.keylo_insights_dictionary_import,
  'file.create': m.keylo_insights_file_create,
  'file.delete': m.keylo_insights_file_delete,
  'invitation.create': m.keylo_audit_action_invite,
  'job.create': m.keylo_insights_job_create,
  'job.cancel': m.keylo_insights_job_cancel,
  'job.result.delete': m.keylo_insights_job_result_delete,
  'member.roles.replace': m.keylo_audit_action_roles,
  'department.create': m.keylo_department_action_create,
  'department.replace': m.keylo_department_action_edit,
  'department.disable': m.keylo_department_action_disable,
  'department.enable': m.keylo_department_action_enable,
  'role.create': m.keylo_audit_action_create_role,
  'role.replace': m.keylo_audit_action_edit_role,
  'role.disable': m.keylo_audit_action_disable_role,
  'role.enable': m.keylo_audit_action_enable_role,
  'parameter.replace': m.keylo_workbench_action_parameter_replace,
  'parameter.reset': m.keylo_workbench_action_parameter_reset,
}

type Insights = DashboardInsights | PlatformDashboardInsights

const modulePaths: Record<
  'organization' | 'platform',
  Partial<Record<DashboardModule, ConsolePath>>
> = {
  organization: {
    approval_workflows: '/organization/approvals/workflow',
    approvals: '/organization/approvals',
    announcements: '/announcement-management',
    dictionaries: '/dictionaries',
    files: '/organization/files',
    members: '/organization/members',
    parameters: '/parameters',
  },
  platform: {
    accounts: '/platform/accounts',
    certificates: '/platform/certificates',
    trust_domains: '/platform/certificates/trust-domains',
    certificate_profiles: '/platform/certificates/profiles',
    workload_identities: '/platform/certificates/workload-identities',
    identity_sources: '/platform/identity-sources',
    announcements: '/announcement-management/platform',
    dictionaries: '/dictionaries/platform',
    parameters: '/parameters/platform',
  },
}

function ModuleName({ scope, module }: { scope: Insights['scope']; module: DashboardModule }) {
  const { bootstrap, session, deniedPaths, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  const path = modulePaths[scope][module]
  const allowed =
    path &&
    !transitioning &&
    !logoutUncertain &&
    !organizationUncertain &&
    !deniedPaths.includes(path) &&
    getConsoleAccess(bootstrap, session, path) === 'allowed'
  return allowed ? (
    <PageLink href={path} className="text-primary underline">
      {moduleLabels[module]()}
    </PageLink>
  ) : (
    <span>{moduleLabels[module]()}</span>
  )
}

function ManagementUsers({ data }: { data: Insights }) {
  return (
    <Card className="min-w-0 gap-2 p-4 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-muted-foreground text-xs font-medium">{m.keylo_insights_users()}</h4>
        <p className="text-muted-foreground text-xs tabular-nums">
          {m.keylo_dashboard_previous()} ·{' '}
          {data.management_users.previous.toLocaleString(getLocale())}
        </p>
      </div>
      <p className="text-3xl font-bold tracking-tight tabular-nums">
        {data.management_users.current.toLocaleString(getLocale())}
      </p>
      <p className="text-muted-foreground text-xs">{m.keylo_insights_users_hint()}</p>
    </Card>
  )
}

function ModuleRanking({ data }: { data: Insights }) {
  const { total, top } = data.modules
  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  return (
    <Card className="min-w-0 gap-3 p-4 shadow-none">
      <h4 className="text-base font-semibold tracking-tight">{m.keylo_insights_modules()}</h4>
      <div className="content-indent grid gap-3">
        <p className="text-muted-foreground text-xs">{m.keylo_insights_modules_hint({ total })}</p>
        {total === 0 ? (
          <p className="text-muted-foreground text-sm">{m.keylo_insights_empty_modules()}</p>
        ) : (
          <ol className="grid gap-3">
            {top.map(({ module, count }, index) => (
              <li key={module} className="grid gap-1.5">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs tabular-nums">{index + 1}.</span>
                    <ModuleName scope={data.scope} module={module} />
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {count} · {percent.format(count / total)}
                  </span>
                </div>
                <div aria-hidden="true" className="bg-muted h-1.5 overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full rounded-full"
                    style={{ width: `${(count / total) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  )
}

function RecentEvents({ data }: { data: Insights }) {
  return (
    <Card className="min-w-0 gap-3 p-4 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold tracking-tight">{m.keylo_insights_recent()}</h4>
        <PageLink
          href={data.scope === 'organization' ? '/audit' : '/audit/platform'}
          className="text-primary text-sm underline"
        >
          {m.keylo_insights_audit_link()}
        </PageLink>
      </div>
      <div className="content-indent">
        {data.recent.length === 0 ? (
          <p className="text-muted-foreground text-sm">{m.keylo_insights_empty_recent()}</p>
        ) : (
          <ol className="border-border ml-1.5 grid gap-0 border-l">
            {data.recent.map((event) => (
              <li key={event.id} className="relative grid gap-1 pb-3 pl-4 text-sm last:pb-0">
                <span
                  aria-hidden="true"
                  className="bg-muted-foreground ring-background absolute top-1.5 -left-1 size-2 rounded-full ring-2"
                />
                <span className="font-medium">
                  {actionLabels[event.action]()} · {moduleLabels[event.module]()}
                </span>
                <span className="text-muted-foreground text-xs">
                  {event.result === 'success'
                    ? m.keylo_audit_success()
                    : event.result === 'failed'
                      ? m.keylo_audit_failed()
                      : m.keylo_audit_denied()}
                  {' · '}
                  <time dateTime={event.occurred_at}>
                    {formatDateTime(event.occurred_at, 'UTC')} UTC
                  </time>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  )
}

function InsightsWindow({ data }: { data: Insights }) {
  return (
    <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <p className="wrap-anywhere tabular-nums">
        {m.keylo_insights_window()} ·{' '}
        <time dateTime={data.window_start}>{formatDateTime(data.window_start, 'UTC')}</time>
        {' – '}
        <time dateTime={data.observed_at}>{formatDateTime(data.observed_at, 'UTC')}</time> UTC
      </p>
      <p className="wrap-anywhere tabular-nums">
        {m.keylo_dashboard_previous()} ·{' '}
        <time dateTime={data.previous_start}>{formatDateTime(data.previous_start, 'UTC')}</time>
        {' – '}
        <time dateTime={data.window_start}>{formatDateTime(data.window_start, 'UTC')}</time> UTC
      </p>
      <p>{m.keylo_insights_basis()}</p>
    </div>
  )
}

function DeniedInsights() {
  const { busy, error, seconds, run } = useFeedback()
  return (
    <div className="grid justify-items-start gap-3">
      <p role="status">{m.keylo_insights_unavailable()}</p>
      {Boolean(error) && <ErrorNotice error={error} seconds={seconds} />}
      <Button
        variant="outline"
        disabled={busy || Boolean(seconds)}
        onClick={() => void run(() => refreshSession())}
      >
        {m.keylo_refresh()}
      </Button>
    </div>
  )
}

/** 详情查询与当前看板共享授权范围，拒绝时保留其他可读指标。 */
export function DashboardInsightsPanel(props: {
  scope: BusinessScope
  range: DashboardRange
  version: number
}) {
  const { deniedPaths } = useKeylo()
  const path =
    props.scope.type === 'organization'
      ? '/organization/dashboard/insights'
      : '/platform/dashboard/insights'
  return deniedPaths.includes(path) ? <DeniedInsights /> : <InsightsQuery {...props} path={path} />
}

function InsightsQuery({
  scope,
  range,
  version,
  path,
}: {
  scope: BusinessScope
  range: DashboardRange
  version: number
  path: string
}) {
  const query = useQuery({
    queryKey: [
      'keylo',
      'workbench',
      scope.type,
      scope.type === 'organization' ? scope.organizationId : '',
      version,
      'dashboard',
      range,
      'insights',
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        (): Promise<Insights> =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationDashboardInsights(scope.organizationId, range, signal)
            : keyloClient.getPlatformDashboardInsights(range, signal),
        version,
        path,
      ),
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (query.isPending) {
    return <PageLoading compact />
  }
  if (query.isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button variant="outline" disabled={Boolean(seconds)} onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  return (
    <div className="grid min-w-0 gap-3">
      <div className="@container min-w-0">
        <div className="grid min-w-0 gap-3 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {query.data.modules.total === 0 && query.data.recent.length === 0 ? (
            <div className="grid min-w-0 items-start gap-3 @3xl:col-span-2 @3xl:grid-cols-3">
              <ManagementUsers data={query.data} />
              <ModuleRanking data={query.data} />
              <RecentEvents data={query.data} />
            </div>
          ) : (
            <>
              <div className="grid content-start gap-3">
                <ManagementUsers data={query.data} />
                <ModuleRanking data={query.data} />
              </div>
              <RecentEvents data={query.data} />
            </>
          )}
        </div>
      </div>
      <InsightsWindow data={query.data} />
    </div>
  )
}
