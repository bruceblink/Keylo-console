import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { lazy, Suspense } from 'react'

import { type DashboardMetrics, type PlatformDashboardMetrics } from './dashboard-contracts'
import { utcLabel } from './dashboard-format'
import { PageLoading } from './page-loading'

const Chart = lazy(() =>
  import('./organization-dashboard-chart').then((module) => ({
    default: module.OrganizationDashboardChart,
  })),
)

function TrendSummary({ data }: { data: DashboardMetrics | PlatformDashboardMetrics }) {
  if (data.current.total === 0) {
    return <p className="text-muted-foreground text-sm">{m.keylo_dashboard_trend_empty()}</p>
  }
  // 分段按时间排序。相同峰值保留最早的时间段。
  const peak = data.buckets.reduce((first, bucket) =>
    bucket.current.total > first.current.total ? bucket : first,
  )
  return (
    <p className="text-muted-foreground text-sm wrap-anywhere tabular-nums">
      {m.keylo_dashboard_trend_peak({
        count: peak.current.total,
        start: formatDateTime(peak.start, 'UTC'),
        end: formatDateTime(peak.end, 'UTC'),
      })}
    </p>
  )
}

/** 数据表在图表代码加载期间仍可使用。 */
export function OrganizationDashboardTrend({
  data,
}: {
  data: DashboardMetrics | PlatformDashboardMetrics
}) {
  return (
    <Card className="min-w-0 gap-3 p-4">
      <h3 className="text-base font-semibold tracking-tight">{m.keylo_dashboard_trend()}</h3>
      <div className="content-indent grid gap-3">
        <TrendSummary data={data} />
        {data.current.total > 0 && (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="w-5 border-t-2 border-[var(--chart-1)]" />
                {m.keylo_dashboard_success()}
              </span>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="w-5 border-t-2 border-dashed border-[var(--chart-2)]"
                />
                {m.keylo_dashboard_failed()}
              </span>
              {data.scope === 'organization' && (
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-5 border-t-2 border-dotted border-[var(--chart-3)]"
                  />
                  {m.keylo_dashboard_denied()}
                </span>
              )}
            </div>
            <Suspense fallback={<PageLoading compact />}>
              <Chart data={data} />
            </Suspense>
          </>
        )}
        <details className="min-w-0">
          <summary className="text-primary cursor-pointer text-sm">
            {m.keylo_dashboard_table()}
          </summary>
          <div
            role="region"
            aria-label={m.keylo_dashboard_table()}
            tabIndex={0}
            className="focus-visible:ring-ring mt-3 overflow-x-auto focus-visible:ring-2"
          >
            <table className="[&_tr>*:not(:last-child)]:border-border w-full text-center text-sm tabular-nums [&_tr>*:not(:last-child)]:border-r">
              <thead>
                <tr className="border-b">
                  <th scope="col" className="p-2 text-center">
                    {m.keylo_dashboard_time()}
                  </th>
                  <th scope="col" className="p-2 text-center">
                    {m.keylo_dashboard_success()}
                  </th>
                  <th scope="col" className="p-2 text-center">
                    {m.keylo_dashboard_failed()}
                  </th>
                  {data.scope === 'organization' && (
                    <>
                      <th scope="col" className="p-2 text-center">
                        {m.keylo_dashboard_denied()}
                      </th>
                      <th scope="col" className="p-2 text-center">
                        {m.keylo_dashboard_system()}
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.buckets.map((bucket) => (
                  <tr key={bucket.start} className="border-b">
                    <th scope="row" className="p-2 font-normal">
                      {utcLabel(bucket.start)}
                    </th>
                    <td className="p-2">{bucket.current.success}</td>
                    <td className="p-2">{bucket.current.failed}</td>
                    {data.scope === 'organization' && (
                      <>
                        <td className="p-2">{bucket.current.denied}</td>
                        <td className="p-2">{bucket.current.system}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </Card>
  )
}
