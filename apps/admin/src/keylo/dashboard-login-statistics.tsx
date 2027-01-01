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
import { PageLoading } from './page-loading'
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
      className="focus-visible:ring-ring min-w-0 overflow-x-auto rounded-lg border focus-visible:ring-2"
    >
      <table className="[&_tr>*:not(:last-child)]:border-border w-full text-center text-sm tabular-nums [&_tr>*:not(:last-child)]:border-r">
        <caption className="px-2 pb-2 text-center font-semibold">{title}</caption>
        <thead>
          <tr className="bg-muted/50 border-b text-xs">
            <th scope="col" className="p-2 text-center">
              {m.keylo_dashboard_login_period()}
            </th>
            <th scope="col" className="p-2 text-center">
              {m.keylo_dashboard_window()}
              <WindowLabel start={data.window_start} end={data.observed_at} />
            </th>
            <th scope="col" className="p-2 text-center">
              {m.keylo_dashboard_previous()}
              <WindowLabel start={data.previous_start} end={data.window_start} />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, current, previous }, index) => (
            <tr key={label} className="border-b">
              <th scope="row" className="p-2 font-normal">
                {label}
              </th>
              <td
                className={
                  data.current || index === 0
                    ? 'p-2'
                    : "text-muted-foreground p-2 before:content-['—']"
                }
              >
                <span className={!data.current && index > 0 ? 'sr-only' : undefined}>
                  {current}
                </span>
              </td>
              <td
                className={
                  data.previous || index === 0
                    ? 'p-2'
                    : "text-muted-foreground p-2 before:content-['—']"
                }
              >
                <span className={!data.previous && index > 0 ? 'sr-only' : undefined}>
                  {previous}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StatisticsData({ data }: { data: Statistics }) {
  const tables = (
    <div className="grid min-w-0 gap-3 @3xl:grid-cols-2">
      <StatisticsTable title={m.keylo_dashboard_login_title()} data={data} rows={countRows(data)} />
      <StatisticsTable
        title={m.keylo_dashboard_login_devices()}
        data={data}
        rows={deviceRows(data.current, data.previous)}
      />
    </div>
  )
  return (
    <>
      <p className="text-muted-foreground text-xs">
        {data.scope === 'platform'
          ? m.keylo_dashboard_login_basis_platform()
          : m.keylo_dashboard_login_basis_organization()}
      </p>
      {data.current || data.previous ? (
        tables
      ) : (
        <details className="border-border min-w-0 rounded-lg border p-3">
          <summary className="focus-visible:ring-ring cursor-pointer rounded-sm text-sm font-medium focus-visible:ring-2">
            {m.keylo_dashboard_login_title()} · {m.keylo_dashboard_table()}
          </summary>
          <p className="text-muted-foreground mt-2 text-sm">{m.keylo_dashboard_login_empty()}</p>
          <div className="mt-3">{tables}</div>
        </details>
      )}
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
    <Card className="@container min-w-0 gap-3 p-4 shadow-none">
      <h4 className="text-base font-semibold tracking-tight">{m.keylo_dashboard_login_title()}</h4>
      <div className="content-indent grid gap-3">
        {deniedPaths.includes(path) ? (
          <DeniedStatistics />
        ) : (
          <StatisticsQuery {...props} path={path} />
        )}
      </div>
    </Card>
  )
}

function useStatisticsQuery(
  { scope, range, version, path }: Props & { path: string },
  chart = false,
) {
  return useQuery({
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
    ...(chart ? { refetchOnMount: false } : {}),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

function StatisticsQuery({ scope, range, version, path }: Props & { path: string }) {
  const query = useStatisticsQuery({ scope, range, version, path })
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
  return <StatisticsData data={query.data} />
}

const devices = ['desktop', 'mobile', 'tablet', 'unknown'] as const

function DeviceDistribution({ data }: { data: Statistics }) {
  const period = data.current
  if (!period?.successful) {
    return <p className="text-muted-foreground text-sm">{m.keylo_dashboard_login_empty()}</p>
  }
  let offset = 0
  const segments = devices.map((device, index) => {
    const count = period.devices[device]
    const share = count / period.successful
    const segment = { device, count, share, offset, color: `var(--chart-${index + 1})` }
    offset += share * 100
    return segment
  })
  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 1 })
  return (
    <>
      <div className="relative mx-auto size-36">
        <svg aria-hidden="true" viewBox="0 0 100 100" className="size-full -rotate-90">
          <circle cx="50" cy="50" r="39" fill="none" stroke="var(--muted)" strokeWidth="12" />
          {segments
            .filter(({ share }) => share > 0)
            .map(({ device, share, offset, color }) => (
              <circle
                key={device}
                cx="50"
                cy="50"
                r="39"
                fill="none"
                stroke={color}
                strokeWidth="12"
                pathLength="100"
                strokeDasharray={`${share * 100} ${100 - share * 100}`}
                strokeDashoffset={-offset}
              />
            ))}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-xl font-bold tabular-nums">
          {period.successful.toLocaleString(getLocale())}
        </div>
      </div>
      <ul className="grid gap-2 text-xs">
        {segments.map(({ device, count, share, color }) => (
          <li key={device} className="grid gap-1">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="flex-1">{deviceLabels[device]()}</span>
              <span className="text-muted-foreground tabular-nums">
                {count.toLocaleString(getLocale())} · {percent.format(share)}
              </span>
            </div>
            <div aria-hidden="true" className="bg-muted h-1 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full"
                style={{ width: `${share * 100}%`, backgroundColor: color }}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function DeviceChartQuery(props: Props & { path: string }) {
  const query = useStatisticsQuery(props, true)
  if (query.isPending) {
    return <PageLoading compact />
  }
  if (query.isError) {
    return null
  }
  return <DeviceDistribution data={query.data} />
}

/** 复用登录统计查询。权限被撤销时立即隐藏设备数据。 */
export function DashboardDeviceChart(props: Props) {
  const { deniedPaths } = useKeylo()
  const path =
    props.scope.type === 'organization'
      ? '/organization/dashboard/login-statistics'
      : '/platform/dashboard/login-statistics'
  return (
    <Card className="min-w-0 gap-3 p-4 shadow-none">
      <h3 className="text-base font-semibold tracking-tight">
        {m.keylo_dashboard_login_devices()}
      </h3>
      <div className="content-indent">
        {!deniedPaths.includes(path) && <DeviceChartQuery {...props} path={path} />}
      </div>
    </Card>
  )
}
