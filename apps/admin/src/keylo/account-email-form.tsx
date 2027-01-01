import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { type FormEvent } from 'react'

import { type AccountEmail, type AccountEmailRequest } from './account-email-contracts'
import { codeProps, Field } from './feedback'

export type EmailIntent = 'request' | 'resend'

/** 复验信息只从当前表单读取，提交后立即清空密码和验证码。 */
export function AccountEmailForm({
  intent,
  email,
  totp,
  busy,
  onSubmit,
  onCancel,
}: {
  intent: EmailIntent
  email: AccountEmail
  totp: boolean
  busy: boolean
  onSubmit: (input: AccountEmailRequest) => void
  onCancel: () => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const address = intent === 'resend' ? email.pending?.email : data.get('email')
    const password = data.get('password')
    const code = data.get('code')
    if (typeof address !== 'string' || typeof password !== 'string') {
      return
    }
    for (const name of ['password', 'code']) {
      const field = form.elements.namedItem(name)
      if (field instanceof HTMLInputElement) {
        field.value = ''
      }
    }
    onSubmit({
      email: address.trim(),
      password,
      ...(typeof code === 'string' && code ? { code } : {}),
    })
  }

  return (
    <form method="post" className="grid min-w-0 gap-3" onSubmit={submit}>
      {intent === 'request' ? (
        <Field
          name="email"
          label={m.keylo_email_address()}
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          defaultValue={email.email.endsWith('@keylo.invalid') ? '' : email.email}
          disabled={busy}
          required
        />
      ) : (
        <p className="text-sm wrap-anywhere">{email.pending?.email}</p>
      )}
      <Field
        name="password"
        label={m.keylo_totp_password()}
        type="password"
        autoComplete="current-password"
        disabled={busy}
        required
      />
      {totp && <Field name="code" label={m.keylo_code()} {...codeProps} disabled={busy} required />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {intent === 'resend' ? m.keylo_email_resend() : m.keylo_email_send()}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {m.keylo_cancel()}
        </Button>
      </div>
    </form>
  )
}
