import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

import { type AccountTotpStatus } from './account-totp-contracts'
import { AccountTotpNotifications } from './account-totp-notifications'
import { KeyloError } from './client'
import { ErrorNotice } from './feedback'

function totpError(error: unknown) {
  if (error instanceof KeyloError) {
    if (error.status === 403 || error.status === 400) {
      return m.keylo_totp_invalid()
    }
    if (error.status === 409) {
      return m.keylo_totp_conflict()
    }
  }
  return undefined
}

type SummaryProps = {
  status?: AccountTotpStatus
  error: unknown
  lostCodes: boolean
  remaining?: number
  recoveryAvailable: boolean
  mode: 'default' | 'recovery' | 'rebind'
  expired: boolean
  username?: string
  onMode: (mode: 'default' | 'recovery' | 'rebind') => void
  onRetry: () => void
}

export function TotpStatusSummary({
  status,
  error,
  lostCodes,
  remaining,
  recoveryAvailable,
  mode,
  expired,
  username,
  onMode,
  onRetry,
}: SummaryProps) {
  return (
    <>
      <ErrorNotice error={error} message={totpError(error)} />
      {lostCodes && <p role="alert">{m.keylo_recovery_codes_lost()}</p>}
      {!status && !error && <p role="status">{m.keylo_loading()}</p>}
      {!status && Boolean(error) && (
        <Button
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            onRetry()
          }}
        >
          {m.keylo_retry()}
        </Button>
      )}
      {status && !status.available && <p role="status">{m.keylo_totp_unavailable()}</p>}
      {status && (
        <p role="status" className="text-muted-foreground text-sm">
          {status.enabled ? m.keylo_totp_status_enabled() : m.keylo_totp_status_disabled()}
        </p>
      )}
      {status?.required && (
        <p className="text-muted-foreground text-sm">{m.keylo_totp_required()}</p>
      )}
      {status && <AccountTotpNotifications />}
      {status?.enabled && recoveryAvailable && remaining !== undefined && mode === 'default' && (
        <div className="grid gap-2">
          <p className="text-muted-foreground text-sm">
            {m.keylo_recovery_codes_remaining({ count: remaining })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => onMode('recovery')}>
              {m.keylo_recovery_codes_generate()}
            </Button>
            {username && (
              <Button type="button" variant="outline" onClick={() => onMode('rebind')}>
                {m.keylo_totp_rebind_current()}
              </Button>
            )}
          </div>
        </div>
      )}
      {status?.enabled && !recoveryAvailable && (
        <p role="status">{m.keylo_totp_upgrade_required()}</p>
      )}
      {mode === 'recovery' && (
        <p className="text-muted-foreground text-sm">{m.keylo_recovery_codes_replace_hint()}</p>
      )}
      {expired && <p role="status">{m.keylo_totp_expired()}</p>}
    </>
  )
}
