import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'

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
import { DashboardHealthPanel } from './dashboard-health'
import { DashboardInsightsPanel } from './dashboard-insights'
import { DashboardDeviceChart, DashboardLoginStatistics } from './dashboard-login-statistics'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { OrganizationDashboardTrend } from './organization-dashboard-trend'
import { PageLoading } from './page-loading'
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

function MetricSparkline({ values }: { values: number[] }) {
  const gradient = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const max = Math.max(...values, 1)
  const points = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * 100
    const y = 28 - (value / max) * 24
    return `${x},${y}`
  })
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className="text-chart-1 h-9 w-full"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={`0,32 ${points.join(' ')} 100,32`} fill={`url(#${gradient})`} />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function DashboardMetricCards({ data }: { data: AuditMetrics }) {
  const items = [
    [m.keylo_dashboard_total(), 'total', data.current.total, data.previous.total],
    [m.keylo_dashboard_success(), 'success', data.current.success, data.previous.success],
    [m.keylo_dashboard_failed(), 'failed', data.current.failed, data.previous.failed],
    ...(data.scope === 'organization'
      ? [[m.keylo_dashboard_denied(), 'denied', data.current.denied, data.previous.denied] as const]
      : []),
  ] as const
  return (
    <dl
      className={`grid grid-cols-2 gap-3 ${data.scope === 'organization' ? '@3xl:grid-cols-4' : '@3xl:grid-cols-3'}`}
    >
      {items.map(([label, key, current, previous]) => (
        <Card
          key={label}
          className="flex min-w-0 flex-col items-start gap-1 overflow-hidden p-3 shadow-none sm:p-4"
        >
          <dt className="text-muted-foreground text-xs font-medium wrap-anywhere">{label}</dt>
          <dd className="content-indent text-3xl font-bold tracking-tight tabular-nums">
            {current.toLocaleString()}
          </dd>
          <dd className="content-indent text-muted-foreground text-xs wrap-anywhere tabular-nums">
            {m.keylo_dashboard_previous()} · {previous.toLocaleString()}
          </dd>
          {data.buckets.some((bucket) => bucket.current[key] > 0) && (
            <dd className="content-indent w-full">
              <MetricSparkline values={data.buckets.map((bucket) => bucket.current[key])} />
            </dd>
          )}
        </Card>
      ))}
    </dl>
  )
}

function DashboardData({
  data,
  scope,
  range,
  version,
  loginAllowed,
}: {
  data: AuditMetrics
  scope: BusinessScope
  range: DashboardRange
  version: number
  loginAllowed: boolean
}) {
  return (
    <>
      <DashboardMetricCards data={data} />
      <div
        className={`grid min-w-0 items-start gap-3 ${loginAllowed ? '@3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}
      >
        <OrganizationDashboardTrend data={data} />
        {loginAllowed && <DashboardDeviceChart scope={scope} range={range} version={version} />}
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <p className="wrap-anywhere tabular-nums">
          {m.keylo_dashboard_window()} · {utcLabel(data.window_start)} –{' '}
          {utcLabel(data.observed_at)} UTC
        </p>
        <p className="wrap-anywhere tabular-nums">
          {m.keylo_dashboard_previous()} · {utcLabel(data.previous_start)} –{' '}
          {utcLabel(data.window_start)} UTC
        </p>
        <p>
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
      </div>
    </>
  )
}

function AuditMetricsQuery({
  scope,
  range,
  version,
  loginAllowed,
}: {
  scope: BusinessScope
  range: DashboardRange
  version: number
  loginAllowed: boolean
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
      {!query.isError && query.data && (
        <DashboardData
          data={query.data}
          scope={scope}
          range={range}
          version={version}
          loginAllowed={loginAllowed}
        />
      )}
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
  const healthAllowed =
    scope.type === 'organization'
      ? session?.permissions.includes('organization.members.read')
      : session?.platform_permissions.includes('platform.audit.read')
  return (
    <section className="@container grid min-w-0 gap-3">
      {(auditAllowed || loginAllowed || dictionaryJobOrganization) && (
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
          <div
            role="group"
            aria-label={m.keylo_dashboard_range()}
            className="ms-auto flex flex-wrap justify-end gap-1"
          >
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
      )}
      <div
        className={
          auditAllowed || loginAllowed || dictionaryJobOrganization
            ? 'content-indent grid gap-3'
            : 'grid gap-3'
        }
      >
        {auditAllowed && (
          <>
            <AuditMetricsQuery
              scope={scope}
              range={range}
              version={version}
              loginAllowed={Boolean(loginAllowed)}
            />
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
        {healthAllowed && <DashboardHealthPanel scope={scope} version={version} />}
      </div>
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
      <div className="content-indent">
        <DashboardQuery scope={scope} version={version} />
      </div>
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
      session.permissions.includes('organization.dictionary_job_statistics.read') ||
      session.permissions.includes('organization.members.read'))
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
