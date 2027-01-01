import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { ErrorNotice, useRetrySeconds } from './feedback'
import { PageLink } from './navigation'

function EntryError({ error, retry }: { error: unknown; retry: () => void }) {
  const [failedAt] = useState(Date.now)
  const seconds = useRetrySeconds(error, failedAt)
  return (
    <div className="grid gap-3">
      <ErrorNotice error={error} seconds={seconds} />
      <Button type="button" variant="outline" disabled={Boolean(seconds)} onClick={retry}>
        {m.keylo_retry()}
      </Button>
    </div>
  )
}

export function SignInNotices({
  pending,
  error,
  unavailable,
  mfaUnavailable,
  retry,
}: {
  pending: boolean
  error?: unknown
  unavailable?: boolean
  mfaUnavailable: boolean
  retry: () => void
}) {
  return (
    <>
      {!pending && new URLSearchParams(window.location.search).get('setup') === 'complete' && (
        <p role="status" className="auth-message">
          {m.keylo_setup_complete()}
        </p>
      )}
      {!pending && new URLSearchParams(window.location.search).get('setup') === 'mfa' && (
        <p role="status" className="auth-message">
          {m.keylo_setup_complete_mfa()}
        </p>
      )}
      {!pending && new URLSearchParams(window.location.search).get('recovery') === 'lost' && (
        <p role="alert" className="auth-message">
          {m.keylo_recovery_codes_lost()}
        </p>
      )}
      {!pending && new URLSearchParams(window.location.search).get('totp') === 'unknown' && (
        <p role="alert" className="auth-message">
          {m.keylo_totp_rebind_unknown()}
        </p>
      )}
      {!pending && new URLSearchParams(window.location.search).get('totp') === 'enabled' && (
        <p role="status" className="auth-message">
          {m.keylo_totp_enabled_notice()}
        </p>
      )}
      {!pending && new URLSearchParams(window.location.search).get('totp') === 'disabled' && (
        <p role="status" className="auth-message">
          {m.keylo_totp_disabled_notice()}
        </p>
      )}
      {Boolean(error) && <EntryError error={error} retry={retry} />}
      {unavailable && (
        <div className="grid gap-3">
          <p role="alert" className="auth-message">
            {mfaUnavailable ? m.keylo_setup_mfa_unavailable() : m.keylo_unavailable()}
          </p>
          <Button type="button" variant="outline" onClick={retry}>
            {m.keylo_retry()}
          </Button>
        </div>
      )}
    </>
  )
}

export function SignInLinks({
  pending,
  available,
  passwordRecovery,
  invitations,
  onRebind,
}: {
  pending: boolean
  available: boolean
  passwordRecovery: boolean
  invitations: boolean
  onRebind: () => void
}) {
  return (
    <>
      {!pending && available && (passwordRecovery || invitations) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {passwordRecovery && (
            <a
              href="/account/password-reset"
              className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4 focus-visible:outline-2"
            >
              {m.keylo_public_forgot()}
            </a>
          )}
          {invitations && (
            <PageLink
              href="/accept-invitation"
              className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4 focus-visible:outline-2"
            >
              {m.keylo_accept_title()}
            </PageLink>
          )}
        </div>
      )}
      {!pending && available && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-9 max-w-full justify-self-start whitespace-normal"
          onClick={onRebind}
        >
          {m.keylo_totp_rebind_login()}
        </Button>
      )}
    </>
  )
}
