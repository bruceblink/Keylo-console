import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useQuery } from '@tanstack/react-query'

import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { type DashboardRange } from './dashboard-contracts'
import { type DashboardDictionaryJobHealth } from './dashboard-dictionary-health-contracts'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { PageLoading } from './page-loading'
import { refreshSession } from './session-actions'
import { useKeylo } from './store'

type Period = NonNullable<DashboardDictionaryJobHealth['current']>
type Counts = Period['import']
type Row = { label: string; current: string; previous: string }

const countFields = ['total', 'queued', 'running', 'succeeded', 'failed', 'cancelled'] as const

const countLabels = {
  total: m.keylo_dashboard_dictionary_job_total,
  queued: m.keylo_dashboard_dictionary_job_queued,
  running: m.keylo_dashboard_dictionary_job_running,
  succeeded: m.keylo_dashboard_dictionary_job_succeeded,
  failed: m.keylo_dashboard_dictionary_job_failed,
  cancelled: m.keylo_dashboard_dictionary_job_cancelled,
} satisfies Record<(typeof countFields)[number], () => string>

const reasonLabels = {
  source_changed: m.keylo_dashboard_dictionary_job_source_changed,
  permission_denied: m.keylo_dashboard_dictionary_job_permission_denied,
  attempts_exhausted: m.keylo_dashboard_dictionary_job_attempts_exhausted,
  invalid_import_file: m.keylo_dashboard_dictionary_job_invalid_import_file,
} satisfies Record<keyof Counts['failure_reasons'], () => string>

function countLabel(value: number | undefined) {
  return value === undefined
    ? m.keylo_dashboard_dictionary_job_empty()
    : value.toLocaleString(getLocale())
}

function countsFor(period: Period | null, kind: 'import' | 'export'): Counts | undefined {
  return period?.[kind]
}

function rows(current: Period | null, previous: Period | null, kind: 'import' | 'export'): Row[] {
  const now = countsFor(current, kind)
  const before = countsFor(previous, kind)
  const result: Row[] = countFields.map((key) => ({
    label: countLabels[key](),
    current: countLabel(now?.[key]),
    previous: countLabel(before?.[key]),
  }))
  const rate = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 1 })
  result.push({
    label: m.keylo_dashboard_dictionary_job_rate_count(),
    current: countLabel(now ? now.succeeded + now.failed : undefined),
    previous: countLabel(before ? before.succeeded + before.failed : undefined),
  })
  result.push({
    label: m.keylo_dashboard_dictionary_job_success_rate(),
    current:
      now?.success_rate === null || now?.success_rate === undefined
        ? now
          ? m.keylo_dashboard_dictionary_job_no_rate_data()
          : m.keylo_dashboard_dictionary_job_empty()
        : rate.format(now.success_rate),
    previous:
      before?.success_rate === null || before?.success_rate === undefined
        ? before
          ? m.keylo_dashboard_dictionary_job_no_rate_data()
          : m.keylo_dashboard_dictionary_job_empty()
        : rate.format(before.success_rate),
  })
  for (const [key, label] of Object.entries(reasonLabels)) {
    result.push({
      label: `${m.keylo_dashboard_dictionary_job_failure_reasons()} · ${label()}`,
      current: countLabel(now?.failure_reasons[key as keyof typeof reasonLabels]),
      previous: countLabel(before?.failure_reasons[key as keyof typeof reasonLabels]),
    })
  }
  return result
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

function HealthTable({
  title,
  data,
  rows: tableRows,
}: {
  title: string
  data: DashboardDictionaryJobHealth
  rows: Row[]
}) {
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
          {tableRows.map(({ label, current, previous }, index) => (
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

function HealthData({ data }: { data: DashboardDictionaryJobHealth }) {
  return (
    <>
      <p className="text-muted-foreground text-xs">
        {m.keylo_dashboard_dictionary_job_health_basis()}
      </p>
      <div className="grid min-w-0 items-start gap-3 @3xl:grid-cols-2">
        {(['import', 'export'] as const).map((kind) => {
          const title =
            kind === 'import'
              ? m.keylo_dashboard_dictionary_job_import()
              : m.keylo_dashboard_dictionary_job_export()
          const table = (
            <HealthTable title={title} data={data} rows={rows(data.current, data.previous, kind)} />
          )
          return data.current?.[kind].total || data.previous?.[kind].total ? (
            <div key={kind} className="min-w-0">
              {table}
            </div>
          ) : (
            <details key={kind} className="border-border min-w-0 rounded-lg border p-3">
              <summary className="focus-visible:ring-ring cursor-pointer rounded-sm text-sm font-medium focus-visible:ring-2">
                {title}
              </summary>
              <p className="text-muted-foreground mt-2 text-sm">
                {m.keylo_dashboard_dictionary_job_empty()}
              </p>
              <div className="mt-3">{table}</div>
            </details>
          )
        })}
      </div>
    </>
  )
}

function DeniedHealth() {
  const { busy, error, seconds, run } = useFeedback()
  return (
    <div className="grid justify-items-start gap-3">
      <p role="status">{m.keylo_dashboard_dictionary_job_denied()}</p>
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

/** 仅读取当前组织的字典导入导出汇总，不提供任务内容或操作者信息。 */
export function DashboardDictionaryJobHealth({
  organizationId,
  range,
  version,
  showTitle = true,
}: {
  organizationId: string
  range: DashboardRange
  version: number
  showTitle?: boolean
}) {
  const { deniedPaths } = useKeylo()
  const path = '/organization/dashboard/dictionary-job-health'
  return (
    <Card className="@container min-w-0 gap-3 p-4 shadow-none">
      {showTitle && (
        <h4 className="text-base font-semibold tracking-tight">
          {m.keylo_dashboard_dictionary_job_health_title()}
        </h4>
      )}
      <div className={showTitle ? 'content-indent' : undefined}>
        {deniedPaths.includes(path) ? (
          <DeniedHealth />
        ) : (
          <HealthQuery
            organizationId={organizationId}
            range={range}
            version={version}
            path={path}
          />
        )}
      </div>
    </Card>
  )
}

function HealthQuery({
  organizationId,
  range,
  version,
  path,
}: {
  organizationId: string
  range: DashboardRange
  version: number
  path: string
}) {
  const query = useQuery({
    queryKey: [
      'keylo',
      'workbench',
      'organization',
      organizationId,
      version,
      'dashboard',
      range,
      'dictionary-job-health',
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        () =>
          keyloClient.getOrganizationDashboardDictionaryJobHealth(organizationId, range, signal),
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
  return <HealthData data={query.data} />
}
