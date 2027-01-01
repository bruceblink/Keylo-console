import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'

import { type AccountEmail } from './account-email-contracts'
import { AccountEmailForm } from './account-email-form'
import { useAccountEmail } from './account-email-state'
import { KeyloError } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { useKeylo } from './store'

/** 邮箱功能缺失时保留登录和其他安全设置。会话切换会卸载表单。 */
export function AccountEmailPanel({ locked }: { locked: boolean }) {
  const enabled = useKeylo((state) => state.bootstrap?.account_email_enabled)
  const version = useKeylo((state) => state.scopeVersion)
  const userId = useKeylo((state) => state.session?.user.id)
  return (
    <section className="bg-card text-card-foreground grid min-w-0 gap-3 rounded-xl border p-4">
      <h2 className="text-base font-semibold tracking-tight">{m.keylo_email_title()}</h2>
      {enabled && userId && !locked ? (
        <EmailControls key={`${userId}:${version}`} userId={userId} version={version} />
      ) : enabled && locked ? null : (
        <p className="text-muted-foreground text-sm">{m.keylo_email_unavailable()}</p>
      )}
    </section>
  )
}

function EmailStatus({ email }: { email: AccountEmail }) {
  const pending = email.pending
  const expired = pending && Date.parse(pending.expires_at) <= Date.now()
  return (
    <>
      <p className="text-sm wrap-anywhere">
        {email.email.toLowerCase().endsWith('@keylo.invalid')
          ? m.keylo_email_placeholder()
          : email.email}
      </p>
      <p className="text-muted-foreground text-sm">
        {email.email_verified ? m.keylo_email_verified() : m.keylo_email_unverified()}
      </p>
      <p className="text-muted-foreground text-sm">
        {email.recovery_eligible ? m.keylo_email_eligible() : m.keylo_email_not_eligible()}
      </p>
      {pending && (
        <p className="text-muted-foreground text-sm wrap-anywhere">
          {m.keylo_email_pending()} {pending.email} ·{' '}
          {formatDateTime(pending.expires_at, Intl.DateTimeFormat().resolvedOptions().timeZone)}
          {expired && ` · ${m.keylo_email_expired()}`}
        </p>
      )}
    </>
  )
}

function EmailControls({ userId, version }: { userId: string; version: number }) {
  const state = useAccountEmail(userId, version)
  const { emailQuery, factorQuery, feedback } = state
  const error = emailQuery.error ?? factorQuery.error
  const seconds = useRetrySeconds(
    error,
    Math.max(emailQuery.errorUpdatedAt, factorQuery.errorUpdatedAt),
  )
  if (error) {
    return (
      <div className="grid gap-2">
        <ErrorNotice error={error} seconds={seconds} />
        <Button type="button" variant="outline" disabled={Boolean(seconds)} onClick={state.retry}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  const email = emailQuery.data
  const totp = factorQuery.data?.enabled
  if (!email || totp === undefined) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {m.keylo_email_loading()}
      </p>
    )
  }
  const disabled = feedback.busy || Boolean(feedback.seconds)
  const conflict =
    feedback.error instanceof KeyloError && feedback.error.code === 'email_request_conflict'
  return (
    <div className="content-indent grid min-w-0 gap-3">
      <EmailStatus email={email} />
      <ErrorNotice
        error={feedback.error}
        seconds={feedback.seconds}
        message={conflict ? m.keylo_email_conflict() : undefined}
      />
      {conflict && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            state.open()
            state.retry()
          }}
        >
          {m.keylo_retry()}
        </Button>
      )}
      {state.notice && (
        <p role="status" className="text-muted-foreground text-sm">
          {state.notice}
        </p>
      )}
      {!email.available ? (
        <p className="text-muted-foreground text-sm">{m.keylo_email_unavailable()}</p>
      ) : state.intent ? (
        <AccountEmailForm
          intent={state.intent}
          email={email}
          totp={totp}
          busy={disabled}
          onSubmit={state.submit}
          onCancel={() => state.open()}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => state.open('request')}
          >
            {m.keylo_email_change()}
          </Button>
          {email.pending && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => state.open('resend')}
            >
              {m.keylo_email_resend()}
            </Button>
          )}
          {email.pending && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => state.cancel(email.pending!.id)}
            >
              {m.keylo_email_cancel_request()}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
