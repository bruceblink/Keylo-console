import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { readBusinessScope } from './business-read'
import { keyloClient } from './client'
import { type DashboardHealth, type PlatformDashboardHealth } from './dashboard-health-contracts'
import { ErrorNotice, useFeedback, useRetrySeconds } from './feedback'
import { PageLoading } from './page-loading'
import { refreshSession } from './session-actions'
import { useKeylo } from './store'

function NotificationDelivery({ data }: { data: DashboardHealth['notification_reach'] }) {
  return (
    <section
      aria-label={m.keylo_health_notification()}
      className="border-border grid min-w-0 gap-2 rounded-lg border p-3"
    >
      <h4 className="font-semibold">{m.keylo_health_notification()}</h4>
      {data === 'unavailable' ? (
        <p className="text-muted-foreground text-sm">{m.keylo_health_unavailable()}</p>
      ) : (
        <>
          {data.recorded_publications === 0 && (
            <p className="text-muted-foreground text-sm">{m.keylo_health_inbox_empty()}</p>
          )}
          <dl className="grid gap-2 text-sm tabular-nums">
            <div className="flex flex-wrap justify-between gap-2">
              <dt>{m.keylo_health_inbox_publications()}</dt>
              <dd>{data.recorded_publications.toLocaleString(getLocale())}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt>{m.keylo_health_inbox_records()}</dt>
              <dd>{data.recipient_records.toLocaleString(getLocale())}</dd>
            </div>
          </dl>
          <p className="text-muted-foreground text-xs">{m.keylo_health_inbox_hint()}</p>
        </>
      )}
    </section>
  )
}

function HealthData({ data }: { data: DashboardHealth | PlatformDashboardHealth }) {
  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  return (
    <>
      <div className="grid min-w-0 gap-3 @2xl:grid-cols-2">
        {data.scope === 'organization' ? (
          <div className="border-border grid min-w-0 gap-2 rounded-lg border p-3">
            <h4 className="font-semibold">{m.keylo_health_members()}</h4>
            <p className="text-2xl font-semibold tabular-nums">
              {data.members.activation_rate === null
                ? m.keylo_health_no_members()
                : percent.format(data.members.activation_rate)}
            </p>
            <p className="text-muted-foreground text-xs tabular-nums">
              {m.keylo_health_member_counts({
                active: data.members.active.toLocaleString(getLocale()),
                total: data.members.total.toLocaleString(getLocale()),
              })}
            </p>
          </div>
        ) : (
          <div className="border-border grid min-w-0 gap-2 rounded-lg border p-3">
            <h4 className="font-semibold">{m.keylo_health_dependencies()}</h4>
            <dl className="grid gap-2 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <dt>{m.keylo_health_database()}</dt>
                <dd>{m.keylo_health_ready()}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt>{m.keylo_health_cache()}</dt>
                <dd>
                  {data.cache === 'ready'
                    ? m.keylo_health_ready()
                    : data.cache === 'disabled'
                      ? m.keylo_health_disabled()
                      : m.keylo_health_not_ready()}
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground text-xs">{m.keylo_health_dependencies_hint()}</p>
          </div>
        )}
        <NotificationDelivery data={data.notification_reach} />
        <div className="border-border grid min-w-0 gap-2 rounded-lg border p-3">
          <h4 className="font-semibold">{m.keylo_health_unavailable_metrics()}</h4>
          <dl className="grid gap-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt>{m.keylo_health_webhook()}</dt>
              <dd className="text-muted-foreground">{m.keylo_health_unavailable()}</dd>
            </div>
          </dl>
          <p className="text-muted-foreground text-xs">{m.keylo_health_unavailable_hint()}</p>
        </div>
      </div>
      <p className="text-muted-foreground text-xs tabular-nums">
        {m.keylo_health_observed()} · {formatDateTime(data.observed_at, 'UTC')} UTC
      </p>
      <p className="text-muted-foreground text-xs">{m.keylo_health_threshold_hint()}</p>
    </>
  )
}

function DeniedHealth() {
  const { busy, error, seconds, run } = useFeedback()
  return (
    <div className="grid justify-items-start gap-2">
      <p role="status">{m.keylo_health_denied()}</p>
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

function HealthQuery({
  scope,
  version,
  path,
}: {
  scope: BusinessScope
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
      'dashboard-health',
    ],
    queryFn: ({ signal }) =>
      readBusinessScope(
        (): Promise<DashboardHealth | PlatformDashboardHealth> =>
          scope.type === 'organization'
            ? keyloClient.getOrganizationDashboardHealth(scope.organizationId, signal)
            : keyloClient.getPlatformDashboardHealth(signal),
        version,
        path,
      ),
    gcTime: 0,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching || Boolean(seconds)}
          onClick={() => void query.refetch()}
        >
          {m.keylo_health_refresh()}
        </Button>
      </div>
      {query.isPending && <PageLoading compact />}
      {query.isError && (
        <div className="grid justify-items-start gap-2">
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
      {!query.isError && query.data && <HealthData data={query.data} />}
    </div>
  )
}

/** 展开后才读取当前范围的即时诊断。权限变化时隐藏旧数据并刷新会话。 */
export function DashboardHealthPanel({
  scope,
  version,
}: {
  scope: BusinessScope
  version: number
}) {
  const { deniedPaths } = useKeylo()
  const path =
    scope.type === 'organization' ? '/organization/dashboard/health' : '/platform/dashboard/health'
  const [open, setOpen] = useState(() => deniedPaths.includes(path))
  return (
    <Card className="@container min-w-0 gap-0 p-4 shadow-none">
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        className="group"
      >
        <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-center justify-between gap-2 rounded-md font-semibold focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
          <h3>{m.keylo_health_title()}</h3>
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        {open && (
          <div className="content-indent mt-3">
            {deniedPaths.includes(path) ? (
              <DeniedHealth />
            ) : (
              <HealthQuery scope={scope} version={version} path={path} />
            )}
          </div>
        )}
      </details>
    </Card>
  )
}
