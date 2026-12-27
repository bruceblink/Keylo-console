import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import {
  type DashboardMetrics,
  type DashboardRange,
  type PlatformDashboardMetrics,
} from './dashboard-contracts'
import { DashboardDictionaryJobHealth } from './dashboard-dictionary-job-health'
import { utcLabel } from './dashboard-format'
import { DashboardInsightsPanel } from './dashboard-insights'
import { DashboardLoginStatistics } from './dashboard-login-statistics'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { OrganizationDashboardTrend } from './organization-dashboard-trend'
import { useKeylo } from './store'

const ranges: readonly DashboardRange[] = ['7d', '30d', '13w']
const dashboardPath = '/organization/dashboard/metrics'
const platformPath = '/platform/dashboard/metrics'
type DashboardScope = 'organization' | 'platform'
type AuditMetrics = DashboardMetrics | PlatformDashboardMetrics

function rangeLabel(range: DashboardRange) {
  switch (range) {
    case '7d':
      return m.keylo_dashboard_7d()
    case '30d':
      return m.keylo_dashboard_30d()
    case '13w':
      return m.keylo_dashboard_13w()
  }
}

function MetricCards({ data }: { data: AuditMetrics }) {
  const items = [
    [m.keylo_dashboard_total(), data.current.total, data.previous.total],
    [m.keylo_dashboard_success(), data.current.success, data.previous.success],
    [m.keylo_dashboard_failed(), data.current.failed, data.previous.failed],
    ...(data.scope === 'organization'
      ? [[m.keylo_dashboard_denied(), data.current.denied, data.previous.denied] as const]
      : []),
  ] as const
  return (
    <dl className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
      {items.map(([label, current, previous]) => (
        <Card key={label} className="min-w-0 gap-1 p-4">
          <dt className="text-muted-foreground text-sm">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{current}</dd>
          <dd className="text-muted-foreground text-sm tabular-nums">
            {m.keylo_dashboard_previous()} · {previous}
          </dd>
        </Card>
      ))}
    </dl>
  )
}

function DashboardData({ data }: { data: AuditMetrics }) {
  return (
    <>
      <p className="text-muted-foreground text-sm wrap-anywhere tabular-nums">
        {m.keylo_dashboard_window()} · {utcLabel(data.window_start)} – {utcLabel(data.observed_at)}{' '}
        UTC
        <br />
        {m.keylo_dashboard_previous()} · {utcLabel(data.previous_start)} –{' '}
        {utcLabel(data.window_start)} UTC
      </p>
      <p className="text-muted-foreground text-sm">
        {data.scope === 'organization'
          ? m.keylo_dashboard_coverage()
          : m.keylo_dashboard_recorded_coverage()}
        {data.scope === 'organization' && (
          <>
            {' '}
            · {m.keylo_dashboard_system()}: {data.current.system}
          </>
        )}
      </p>
      <MetricCards data={data} />
      <OrganizationDashboardTrend data={data} />
    </>
  )
}

function AuditMetricsQuery({
  scope,
  range,
  version,
}: {
  scope: BusinessScope
  range: DashboardRange
  version: number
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
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        (): Promise<AuditMetrics> =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationDashboardMetrics(scope.organizationId, range, signal)
            : keyloClient.getPlatformDashboardMetrics(range, signal),
        version,
        scope.type === 'organization' ? dashboardPath : platformPath,
      ),
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <>
      {query.isPending && <p role="status">{m.keylo_loading()}</p>}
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
      {!query.isError && query.data && <DashboardData data={query.data} />}
    </>
  )
}

function DashboardQuery({ scope, version }: { scope: BusinessScope; version: number }) {
  const [range, setRange] = useState<DashboardRange>('30d')
  const { session, deniedPaths } = useKeylo()
  const auditAllowed =
    scope.type === 'organization'
      ? session?.permissions.includes('organization.audit.read') &&
        !deniedPaths.includes(dashboardPath)
      : session?.platform_permissions.includes('platform.audit.read') &&
        !deniedPaths.includes(platformPath)
  const loginAllowed =
    scope.type === 'organization'
      ? session?.permissions.includes('organization.login_statistics.read')
      : session?.platform_permissions.includes('platform.login_statistics.read')
  const dictionaryJobOrganization =
    scope.type === 'organization' &&
    session?.permissions.includes('organization.dictionary_job_statistics.read')
      ? scope.organizationId
      : undefined
  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">
          {auditAllowed
            ? scope.type === 'organization'
              ? m.keylo_dashboard_title()
              : m.keylo_dashboard_platform_title()
            : loginAllowed
              ? scope.type === 'organization'
                ? m.keylo_dashboard_login_organization_title()
                : m.keylo_dashboard_login_platform_title()
              : m.keylo_dashboard_dictionary_job_health_title()}
        </h3>
        <div role="group" aria-label={m.keylo_dashboard_range()} className="flex flex-wrap gap-1">
          {ranges.map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={item === range ? 'default' : 'outline'}
              aria-pressed={item === range}
              onClick={() => setRange(item)}
            >
              {rangeLabel(item)}
            </Button>
          ))}
        </div>
      </div>
      {auditAllowed && (
        <>
          <AuditMetricsQuery scope={scope} range={range} version={version} />
          <DashboardInsightsPanel scope={scope} range={range} version={version} />
        </>
      )}
      {loginAllowed && <DashboardLoginStatistics scope={scope} range={range} version={version} />}
      {dictionaryJobOrganization && (
        <DashboardDictionaryJobHealth
          organizationId={dictionaryJobOrganization}
          range={range}
          version={version}
          showTitle={Boolean(auditAllowed || loginAllowed)}
        />
      )}
    </section>
  )
}

function DashboardScopes({
  organization,
  platformAllowed,
  version,
}: {
  organization?: Extract<BusinessScope, { type: 'organization' }>
  platformAllowed: boolean
  version: number
}) {
  const [selected, setSelected] = useState<DashboardScope>('organization')
  const scope: BusinessScope | undefined =
    platformAllowed && selected === 'platform'
      ? { type: 'platform' }
      : (organization ?? (platformAllowed ? { type: 'platform' } : undefined))
  if (!scope) {
    return null
  }
  return (
    <section className="grid min-w-0 gap-3">
      {organization && platformAllowed && (
        <div
          role="group"
          aria-label={m.keylo_dashboard_scope()}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-sm font-medium">{m.keylo_dashboard_scope()}</span>
          {(['organization', 'platform'] as const).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={scope.type === item ? 'default' : 'outline'}
              aria-pressed={scope.type === item}
              onClick={() => setSelected(item)}
            >
              {item === 'organization'
                ? m.keylo_dashboard_organization()
                : m.keylo_dashboard_platform()}
            </Button>
          ))}
        </div>
      )}
      <DashboardQuery scope={scope} version={version} />
    </section>
  )
}

/** 按授权范围使用独立查询键。会话 scopeVersion 变化时重置看板。 */
export function AuditDashboard() {
  const {
    session,
    bootstrap,
    scopeVersion,
    transitioning,
    logoutUncertain,
    organizationUncertain,
    deniedPaths,
  } = useKeylo()
  const org = session?.active_organization_id
  if (
    !session ||
    !bootstrap?.modules.includes('resources') ||
    !bootstrap.modules.includes('organization-management') ||
    transitioning ||
    logoutUncertain ||
    organizationUncertain
  ) {
    return null
  }
  const organization =
    org &&
    session.organizations.some((item) => item.id === org) &&
    ((session.permissions.includes('organization.audit.read') &&
      !deniedPaths.includes(dashboardPath)) ||
      session.permissions.includes('organization.login_statistics.read') ||
      session.permissions.includes('organization.dictionary_job_statistics.read'))
      ? { type: 'organization' as const, organizationId: org }
      : undefined
  const platformAllowed =
    (session.platform_permissions.includes('platform.audit.read') &&
      !deniedPaths.includes(platformPath)) ||
    session.platform_permissions.includes('platform.login_statistics.read')
  if (!organization && !platformAllowed) {
    return null
  }
  return (
    <DashboardScopes
      key={scopeVersion}
      organization={organization}
      platformAllowed={platformAllowed}
      version={scopeVersion}
    />
  )
}
