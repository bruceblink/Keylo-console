import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { ShieldAlert } from 'lucide-react'

import {
  ListBody,
  ListCell,
  ListEmptyState,
  ListHead,
  ListHeader,
  ListPanelFooter,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { Pagination } from './org-ui'
import {
  renewalAlertSeveritySchema,
  type PlatformCertificateRenewalAlert,
  type RenewalAlertSeverity,
  type RenewalTaskStatus,
} from './platform-certificate-renewal-alert-contracts'

const severityLabels: Record<RenewalAlertSeverity, () => string> = {
  expired: m.keylo_renewal_alert_expired,
  expiring: m.keylo_renewal_alert_expiring,
}
const taskLabels: Record<RenewalTaskStatus, () => string> = {
  queued: m.keylo_transfer_queued,
  running: m.keylo_transfer_running,
  succeeded: m.keylo_dashboard_dictionary_job_succeeded,
  failed: m.keylo_dashboard_dictionary_job_failed,
  cancelled: m.keylo_dashboard_dictionary_job_cancelled,
}

export function CertificateViewSwitch({
  alerts,
  onChange,
}: {
  alerts: boolean
  onChange: (alerts: boolean) => void
}) {
  return (
    <fieldset className="border-border bg-muted/50 flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg border p-0.5">
      <legend className="sr-only">{m.keylo_certificates_page()}</legend>
      {[false, true].map((value) => (
        <label
          key={String(value)}
          className={cn(
            'text-muted-foreground has-focus-visible:ring-ring relative flex min-h-8 cursor-pointer items-center rounded-md border border-transparent px-3 text-sm font-medium has-focus-visible:ring-2',
            alerts === value && 'border-border bg-card text-foreground shadow-xs',
          )}
        >
          <input
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            type="radio"
            name="platform-certificate-view"
            checked={alerts === value}
            onChange={() => onChange(value)}
          />
          {value ? m.keylo_renewal_alert_title() : m.keylo_renewal_alert_certificates()}
        </label>
      ))}
    </fieldset>
  )
}

export function RenewalAlertFilters({
  days,
  severity,
  onDaysChange,
  onSeverityChange,
}: {
  days: number
  severity?: RenewalAlertSeverity
  onDaysChange: (days: number) => void
  onSeverityChange: (severity: RenewalAlertSeverity | undefined) => void
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <label htmlFor="renewal-alert-days" className="flex items-center gap-2">
        {m.keylo_renewal_alert_window()}
        <select
          id="renewal-alert-days"
          className="border-input bg-background h-9 rounded-md border px-3"
          value={days}
          onChange={(event) => onDaysChange(Number(event.target.value))}
        >
          {[7, 30, 90].map((value) => (
            <option key={value} value={value}>
              {m.keylo_renewal_alert_days({ days: value })}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor="renewal-alert-severity" className="flex items-center gap-2">
        {m.keylo_renewal_alert_severity()}
        <select
          id="renewal-alert-severity"
          className="border-input bg-background h-9 rounded-md border px-3"
          value={severity ?? ''}
          onChange={(event) =>
            onSeverityChange(
              renewalAlertSeveritySchema.optional().parse(event.target.value || undefined),
            )
          }
        >
          <option value="">{m.keylo_platform_accounts_all()}</option>
          {renewalAlertSeveritySchema.options.map((value) => (
            <option key={value} value={value}>
              {severityLabels[value]()}
            </option>
          ))}
        </select>
      </label>
      <p className="text-muted-foreground w-full">{m.keylo_renewal_alert_window_hint()}</p>
    </div>
  )
}

function RenewalAlertTable({
  items,
  onRecover,
  recoveryBlocked,
}: {
  items: PlatformCertificateRenewalAlert[]
  onRecover?: (id: string, trigger: HTMLButtonElement) => void
  recoveryBlocked?: boolean
}) {
  return (
    <ListTable label={m.keylo_renewal_alert_title()}>
      <ListHeader>
        <ListRow>
          <ListHead>{m.keylo_renewal_alert_id()}</ListHead>
          <ListHead>{m.keylo_certificates_subject()}</ListHead>
          <ListHead>{m.keylo_certificates_domain()}</ListHead>
          <ListHead>{m.keylo_renewal_alert_expiry()}</ListHead>
          <ListHead>{m.keylo_renewal_alert_severity()}</ListHead>
          <ListHead>{m.keylo_renewal_alert_renewal()}</ListHead>
          <ListHead>{m.keylo_renewal_alert_recovery()}</ListHead>
          {onRecover && <ListHead>{m.keylo_renewal_recovery_action()}</ListHead>}
        </ListRow>
      </ListHeader>
      <ListBody>
        {items.map((item) => (
          <ListRow key={item.certificate_id}>
            <ListCell className="wrap-anywhere whitespace-normal tabular-nums">
              {item.certificate_id}
            </ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.subject}</ListCell>
            <ListCell className="wrap-anywhere whitespace-normal">{item.trust_domain}</ListCell>
            <ListCell className="tabular-nums">
              <time dateTime={item.not_after}>{formatDateTime(item.not_after, 'UTC')}</time>
            </ListCell>
            <ListCell>
              <ListStatus tone={item.severity === 'expired' ? 'destructive' : 'warning'}>
                {severityLabels[item.severity]()}
              </ListStatus>
            </ListCell>
            <ListCell>
              {item.renewal_status
                ? taskLabels[item.renewal_status]()
                : m.keylo_renewal_alert_no_task()}
            </ListCell>
            <ListCell>
              {item.recovery_status
                ? taskLabels[item.recovery_status]()
                : m.keylo_renewal_alert_no_task()}
            </ListCell>
            {onRecover && (
              <ListCell>
                {item.severity === 'expiring' &&
                  item.renewal_status === 'failed' &&
                  (!item.recovery_status ||
                    item.recovery_status === 'failed' ||
                    item.recovery_status === 'cancelled') && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={recoveryBlocked}
                      aria-label={m.keylo_renewal_recovery_target({ id: item.certificate_id })}
                      onClick={(event) => onRecover(item.certificate_id, event.currentTarget)}
                    >
                      {m.keylo_renewal_recovery_action()}
                    </Button>
                  )}
              </ListCell>
            )}
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

export function RenewalAlertResults({
  items,
  pagination,
  refreshing,
  onPage,
  onRecover,
  recoveryBlocked,
}: {
  items: PlatformCertificateRenewalAlert[]
  pagination: Parameters<typeof Pagination>[0]['pagination']
  refreshing: boolean
  onPage: (page: number) => void
  onRecover?: (id: string, trigger: HTMLButtonElement) => void
  recoveryBlocked?: boolean
}) {
  return (
    <>
      {items.length ? (
        <RenewalAlertTable items={items} onRecover={onRecover} recoveryBlocked={recoveryBlocked} />
      ) : (
        <ListEmptyState icon={<ShieldAlert />}>{m.keylo_renewal_alert_empty()}</ListEmptyState>
      )}
      <ListPanelFooter>
        <Pagination pagination={pagination} onPageChange={onPage} disabled={refreshing} />
      </ListPanelFooter>
    </>
  )
}
