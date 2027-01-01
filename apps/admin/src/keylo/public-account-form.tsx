import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { type FormEvent } from 'react'

import { Field } from './feedback'

export function PublicAccountForm({
  kind,
  hasToken,
  busy,
  mismatch,
  onSubmit,
}: {
  kind: 'reset' | 'verify'
  hasToken: boolean
  busy: boolean
  mismatch: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>
}) {
  return (
    <form method="post" className="grid gap-3" onSubmit={(event) => void onSubmit(event)}>
      {kind === 'reset' &&
        (hasToken ? (
          <>
            <Field
              name="password"
              label={m.keylo_public_new_password()}
              type="password"
              autoComplete="new-password"
              aria-describedby="keylo-public-password-hint"
              required
            />
            <p id="keylo-public-password-hint" className="text-muted-foreground text-xs">
              {m.keylo_password_hint()}
            </p>
            <Field
              name="confirm_password"
              label={m.keylo_email_confirm_password()}
              type="password"
              autoComplete="new-password"
              error={mismatch ? m.keylo_email_password_mismatch() : undefined}
              required
            />
          </>
        ) : (
          <Field
            name="identifier"
            label={m.keylo_public_identifier()}
            autoComplete="username"
            required
          />
        ))}
      <Button type="submit" disabled={busy}>
        {kind === 'verify'
          ? m.keylo_public_verify()
          : hasToken
            ? m.keylo_public_update_password()
            : m.keylo_public_send_reset()}
      </Button>
    </form>
  )
}
