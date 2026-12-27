import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { type DashboardMetrics, type DashboardRange } from './dashboard-contracts'
import { utcLabel } from './dashboard-format'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { OrganizationDashboardTrend } from './organization-dashboard-trend'
import { useKeylo } from './store'

const ranges: readonly DashboardRange[] = ['7d', '30d', '13w']
const dashboardPath = '/organization/dashboard/metrics'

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

function MetricCards({ data }: { data: DashboardMetrics }) {
  const items = [
    [m.keylo_dashboard_total(), data.current.total, data.previous.total],
    [m.keylo_dashboard_success(), data.current.success, data.previous.success],
    [m.keylo_dashboard_failed(), data.current.failed, data.previous.failed],
    [m.keylo_dashboard_denied(), data.current.denied, data.previous.denied],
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

function DashboardData({ data }: { data: DashboardMetrics }) {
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
        {m.keylo_dashboard_coverage()} · {m.keylo_dashboard_system()}: {data.current.system}
      </p>
      <MetricCards data={data} />
      <OrganizationDashboardTrend data={data} />
    </>
  )
}

function DashboardQuery({ org, version }: { org: string; version: number }) {
  const [range, setRange] = useState<DashboardRange>('30d')
  const query = useQuery({
    queryKey: ['keylo', 'workbench', 'organization', org, version, 'dashboard', range],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () => keyloClient.getOrganizationDashboardMetrics(org, range, signal),
        version,
        dashboardPath,
      ),
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">{m.keylo_dashboard_title()}</h3>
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
    </section>
  )
}

/** 仅已选择组织且具有审计权限的会话加载统计。范围变化时重新挂载查询。 */
export function OrganizationDashboard() {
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
    !org ||
    !session.organizations.some((item) => item.id === org) ||
    !session.permissions.includes('organization.audit.read') ||
    !bootstrap?.modules.includes('resources') ||
    !bootstrap.modules.includes('organization-management') ||
    transitioning ||
    logoutUncertain ||
    organizationUncertain ||
    deniedPaths.includes(dashboardPath)
  ) {
    return null
  }
  return <DashboardQuery key={`${org}:${scopeVersion}`} org={org} version={scopeVersion} />
}
