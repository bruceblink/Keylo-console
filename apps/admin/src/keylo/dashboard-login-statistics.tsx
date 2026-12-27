import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useQuery } from '@tanstack/react-query'

import { type BusinessScope } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { type DashboardRange } from './dashboard-contracts'
import {
  type DashboardLoginStatistics,
  type PlatformDashboardLoginStatistics,
} from './dashboard-login-contracts'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { refreshSession } from './session-actions'
import { useKeylo } from './store'

type Statistics = DashboardLoginStatistics | PlatformDashboardLoginStatistics
type Period = NonNullable<Statistics['current']> | null
type Row = { label: string; current: string; previous: string }

const deviceLabels = {
  desktop: m.keylo_dashboard_login_desktop,
  mobile: m.keylo_dashboard_login_mobile,
  tablet: m.keylo_dashboard_login_tablet,
  unknown: m.keylo_dashboard_login_unknown,
}

function valueLabel(value: number | undefined) {
  return value === undefined ? m.keylo_dashboard_login_empty() : value.toLocaleString(getLocale())
}

function row(label: string, current: number | undefined, previous: number | undefined): Row {
  return { label, current: valueLabel(current), previous: valueLabel(previous) }
}

function countRows(data: Statistics): Row[] {
  const rows = [
    row(m.keylo_dashboard_login_successful(), data.current?.successful, data.previous?.successful),
    row(
      m.keylo_dashboard_login_users(),
      data.current?.distinct_users,
      data.previous?.distinct_users,
    ),
  ]
  if (data.scope === 'organization') {
    return rows
  }
  const rate = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 1 })
  return [
    row(m.keylo_dashboard_login_attempts(), data.current?.attempts, data.previous?.attempts),
    ...rows,
    row(m.keylo_dashboard_failed(), data.current?.failed, data.previous?.failed),
    row(m.keylo_dashboard_login_locked(), data.current?.locked, data.previous?.locked),
    row(
      m.keylo_dashboard_login_unavailable(),
      data.current?.unavailable,
      data.previous?.unavailable,
    ),
    {
      label: m.keylo_dashboard_login_rate(),
      current: data.current ? rate.format(data.current.success_rate) : valueLabel(undefined),
      previous: data.previous ? rate.format(data.previous.success_rate) : valueLabel(undefined),
    },
  ]
}

function deviceRows(current: Period, previous: Period): Row[] {
  return (Object.keys(deviceLabels) as (keyof typeof deviceLabels)[]).map((device) =>
    row(deviceLabels[device](), current?.devices[device], previous?.devices[device]),
  )
}

function WindowLabel({ start, end }: { start: string; end: string }) {
  return (
    <span className="block text-xs font-normal wrap-anywhere">
      <time dateTime={start}>{formatDateTime(start, 'UTC')}</time>
      {' – '}
      <time dateTime={end}>{formatDateTime(end, 'UTC')}</time> UTC
    </span>
  )
}

function StatisticsTable({ title, data, rows }: { title: string; data: Statistics; rows: Row[] }) {
  return (
    <div
      role="region"
      aria-label={title}
      tabIndex={0}
      className="focus-visible:ring-ring min-w-0 overflow-x-auto focus-visible:ring-2"
    >
      <table className="w-full text-left text-sm tabular-nums">
        <caption className="pb-2 text-left font-semibold">{title}</caption>
        <thead>
          <tr className="border-b">
            <th scope="col" className="p-2">
              {m.keylo_dashboard_login_period()}
            </th>
            <th scope="col" className="p-2">
              {m.keylo_dashboard_window()}
              <WindowLabel start={data.window_start} end={data.observed_at} />
            </th>
            <th scope="col" className="p-2">
              {m.keylo_dashboard_previous()}
              <WindowLabel start={data.previous_start} end={data.window_start} />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, current, previous }) => (
            <tr key={label} className="border-b">
              <th scope="row" className="p-2 font-normal">
                {label}
              </th>
              <td className="p-2">{current}</td>
              <td className="p-2">{previous}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StatisticsData({ data }: { data: Statistics }) {
  return (
    <>
      <p className="text-muted-foreground text-sm">
        {data.scope === 'platform'
          ? m.keylo_dashboard_login_basis_platform()
          : m.keylo_dashboard_login_basis_organization()}
      </p>
      <StatisticsTable title={m.keylo_dashboard_login_title()} data={data} rows={countRows(data)} />
      <StatisticsTable
        title={m.keylo_dashboard_login_devices()}
        data={data}
        rows={deviceRows(data.current, data.previous)}
      />
    </>
  )
}

function DeniedStatistics() {
  const { busy, error, seconds, run } = useFeedback()
  return (
    <div className="grid justify-items-start gap-3">
      <p role="status">{m.keylo_dashboard_login_denied()}</p>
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

type Props = { scope: BusinessScope; range: DashboardRange; version: number }

/** 登录统计使用独立权限和查询键，拒绝时不影响审计数据。 */
export function DashboardLoginStatistics(props: Props) {
  const { deniedPaths } = useKeylo()
  const path =
    props.scope.type === 'organization'
      ? '/organization/dashboard/login-statistics'
      : '/platform/dashboard/login-statistics'
  return (
    <Card className="min-w-0 gap-3 p-4">
      <h4 className="font-semibold">{m.keylo_dashboard_login_title()}</h4>
      {deniedPaths.includes(path) ? (
        <DeniedStatistics />
      ) : (
        <StatisticsQuery {...props} path={path} />
      )}
    </Card>
  )
}

function StatisticsQuery({ scope, range, version, path }: Props & { path: string }) {
  const query = useQuery({
    queryKey: [
      'keylo',
      'workbench',
      scope.type,
      scope.type === 'organization' ? scope.organizationId : '',
      version,
      'dashboard',
      range,
      'login-statistics',
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        (): Promise<Statistics> =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationDashboardLoginStatistics(
                scope.organizationId,
                range,
                signal,
              )
            : keyloClient.getPlatformDashboardLoginStatistics(range, signal),
        version,
        path,
      ),
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (query.isPending) {
    return <p role="status">{m.keylo_loading()}</p>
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
  return <StatisticsData data={query.data} />
}
