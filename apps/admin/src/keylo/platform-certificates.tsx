import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Eye, RefreshCw, ShieldCheck } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'

import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { ErrorNotice, useRetrySeconds } from './feedback'
import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListFilterBar,
  ListFilterSelect,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import {
  certificateStatusSchema,
  type CertificateStatus,
  type PlatformCertificate,
} from './platform-certificate-contracts'
import { certificateStatusLabels } from './platform-certificate-labels'
import { usePlatformCertificateLists } from './platform-certificate-list-state'
import {
  CertificateViewSwitch,
  RenewalAlertFilters,
  RenewalAlertResults,
} from './platform-certificate-renewal-alerts'
import { PlatformCertificateRenewalRecoveryDrawer } from './platform-certificate-renewal-recovery'
import { PlatformCertificateDrawer } from './platform-certificate-revocation'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function CertificateTable({
  items,
  onDetail,
}: {
  items: PlatformCertificate[]
  onDetail?: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <ListTable label={m.keylo_certificates_page()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_certificates_serial()}</ListHead>
          <ListHead>{m.keylo_certificates_subject()}</ListHead>
          <ListHead>{m.keylo_certificates_domain()}</ListHead>
          <ListHead>{m.keylo_member_status()}</ListHead>
          <ListHead>{m.keylo_certificates_validity()}</ListHead>
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.id}>
            <ListCell className="font-medium wrap-anywhere whitespace-normal tabular-nums">
              {onDetail ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                  aria-label={m.keylo_certificates_view({ id: item.id })}
                  onClick={(event) => onDetail(item.id, event.currentTarget)}
                >
                  <span className="min-w-0 wrap-anywhere">{item.serial_number}</span>
                  <Eye aria-hidden="true" className="size-3.5 shrink-0" />
                </Button>
              ) : (
                item.serial_number
              )}
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.subject}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell>
              <ListStatus tone={item.status === 'revoked' ? 'destructive' : 'neutral'}>
                {certificateStatusLabels[item.status]()}
              </ListStatus>
            </ListCell>
            <ListCell className="tabular-nums">
              <time dateTime={item.not_before}>{formatDateTime(item.not_before, 'UTC')}</time>
              <span aria-hidden="true"> – </span>
              <time dateTime={item.not_after}>{formatDateTime(item.not_after, 'UTC')}</time>
            </ListCell>
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function CertificateFilters({
  status,
  onChange,
}: {
  status?: CertificateStatus
  onChange: (status: CertificateStatus | undefined) => void
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <label htmlFor="platform-certificate-status" className="flex items-center gap-2">
        {m.keylo_member_status()}
        <ListFilterSelect
          id="platform-certificate-status"
          value={status ?? ''}
          onChange={(event) =>
            onChange(certificateStatusSchema.optional().parse(event.target.value || undefined))
          }
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {certificateStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {certificateStatusLabels[value]()}
            </option>
          ))}
        </ListFilterSelect>
      </label>
    </div>
  )
}

function CertificateResults({
  items,
  pagination,
  refreshing,
  onPage,
  onDetail,
}: {
  items: PlatformCertificate[]
  pagination: Parameters<typeof Pagination>[0]['pagination']
  refreshing: boolean
  onPage: (page: number) => void
  onDetail?: (id: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <>
      {items.length ? (
        <CertificateTable items={items} onDetail={onDetail} />
      ) : (
        <ListEmptyState icon={<ShieldCheck />}>{m.keylo_certificates_empty()}</ListEmptyState>
      )}
      <ListPanelFooter>
        <Pagination pagination={pagination} onPageChange={onPage} disabled={refreshing} />
      </ListPanelFooter>
    </>
  )
}

function QueryContent({
  pending,
  error,
  seconds,
  refreshing,
  onRetry,
  children,
}: {
  pending: boolean
  error: unknown
  seconds: number
  refreshing: boolean
  onRetry: () => void
  children: ReactNode
}) {
  if (pending) {
    return <PageLoading />
  }
  if (error) {
    return (
      <div className="grid justify-items-start gap-3 p-4">
        <ErrorNotice error={error} seconds={seconds} />
        <Button variant="outline" disabled={refreshing} onClick={onRetry}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  return children
}

/** 两个视图分别重置自己的筛选，保留另一个视图的状态。 */
function CertificateListFilters({
  alerts,
  setAlerts,
  status,
  changeStatus,
  days,
  changeDays,
  severity,
  changeSeverity,
}: Pick<
  ReturnType<typeof usePlatformCertificateLists>,
  | 'alerts'
  | 'setAlerts'
  | 'status'
  | 'changeStatus'
  | 'days'
  | 'changeDays'
  | 'severity'
  | 'changeSeverity'
>) {
  return (
    <ListFilterBar
      actions={
        (alerts ? days !== 30 || severity !== undefined : status !== undefined) && (
          <Button
            type="button"
            variant="ghost"
            className="h-9 pointer-coarse:h-11"
            onClick={() => {
              if (alerts) {
                changeDays(30)
                changeSeverity(undefined)
              } else {
                changeStatus(undefined)
              }
            }}
          >
            {m.keylo_platform_accounts_reset()}
          </Button>
        )
      }
    >
      <CertificateViewSwitch alerts={alerts} onChange={setAlerts} />
      {alerts ? (
        <RenewalAlertFilters
          days={days}
          severity={severity}
          onDaysChange={changeDays}
          onSeverityChange={changeSeverity}
        />
      ) : (
        <CertificateFilters status={status} onChange={changeStatus} />
      )}
    </ListFilterBar>
  )
}

function CertificatePageHeader({
  alerts,
  refreshing,
  onRefresh,
}: {
  alerts: boolean
  refreshing: boolean
  onRefresh: () => void
}) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={alerts ? m.keylo_renewal_alert_title() : m.keylo_certificates_page()}
        description={
          alerts ? m.keylo_renewal_alert_description() : m.keylo_certificates_description()
        }
        actions={
          <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
        }
      />
    </ListPanelToolbar>
  )
}

function PlatformCertificatesContent() {
  const writer = useBusinessWrite({ type: 'platform' }, 'certificate-revocation')
  const recoveryWriter = useBusinessWrite({ type: 'platform' }, 'certificate-renewal-recovery')
  const session = useKeylo((state) => state.session)
  const writable =
    session?.platform_permissions.includes('platform.private_ca.certificates.read') &&
    session.platform_permissions.includes('platform.private_ca.certificates.write')
  const [detailId, setDetailId] = useState<string>()
  const [recoveryId, setRecoveryId] = useState<string>()
  const [operationTarget, setOperationTarget] = useState<string>()
  const trigger = useRef<HTMLButtonElement | null>(null)
  const lists = usePlatformCertificateLists()
  const { alerts, query, alertQuery, setPage, setAlertPage } = lists
  const activeQuery = alerts ? alertQuery : query
  const seconds = useRetrySeconds(activeQuery.error, activeQuery.errorUpdatedAt)
  const refreshing = activeQuery.isFetching || Boolean(seconds)

  function closeDetail() {
    if (writer.feedback.busy) {
      return
    }
    writer.clear()
    setDetailId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  function closeRecovery() {
    setRecoveryId(undefined)
    const button = trigger.current
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      }
    })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {!detailId && <BusinessWriteNotice writer={writer} />}
      {!recoveryId && <BusinessWriteNotice writer={recoveryWriter} />}
      <ListPanel
        fill
        header={
          <CertificatePageHeader
            alerts={alerts}
            refreshing={refreshing}
            onRefresh={() => void activeQuery.refetch()}
          />
        }
      >
        <CertificateListFilters {...lists} />
        <QueryContent
          pending={activeQuery.isPending}
          error={activeQuery.isError ? activeQuery.error : undefined}
          seconds={seconds}
          refreshing={refreshing}
          onRetry={() => void activeQuery.refetch()}
        >
          {alerts && alertQuery.data && (
            <RenewalAlertResults
              {...alertQuery.data}
              refreshing={refreshing}
              onPage={setAlertPage}
              recoveryBlocked={recoveryWriter.blocked || recoveryWriter.feedback.busy}
              onRecover={
                writable
                  ? (id, button) => {
                      recoveryWriter.clear()
                      trigger.current = button
                      setRecoveryId(id)
                    }
                  : undefined
              }
            />
          )}
          {!alerts && query.data && (
            <CertificateResults
              {...query.data}
              refreshing={refreshing}
              onPage={setPage}
              onDetail={
                writable
                  ? (id, button) => {
                      trigger.current = button
                      setDetailId(id)
                    }
                  : undefined
              }
            />
          )}
        </QueryContent>
      </ListPanel>
      <PlatformCertificateDrawer
        id={detailId}
        onClose={closeDetail}
        writer={writer}
        operationTarget={operationTarget}
        onSubmitTarget={setOperationTarget}
        onRefreshList={() => void query.refetch()}
      />
      <PlatformCertificateRenewalRecoveryDrawer
        id={writable ? recoveryId : undefined}
        writer={recoveryWriter}
        onClose={closeRecovery}
        onRefreshList={() => void alertQuery.refetch()}
      />
    </div>
  )
}

export function PlatformCertificatesPage() {
  usePageTitle(m.keylo_certificates_page())
  const { scopeVersion, session, transitioning, logoutUncertain, organizationUncertain } =
    useKeylo()
  if (
    transitioning ||
    logoutUncertain ||
    organizationUncertain ||
    !session?.platform_permissions.includes('platform.private_ca.certificates.read')
  ) {
    return null
  }
  return <PlatformCertificatesContent key={scopeVersion} />
}
