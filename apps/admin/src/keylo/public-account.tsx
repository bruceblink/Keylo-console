import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useRef, useState, type FormEvent } from 'react'

import { validPassword } from './account-validation'
import { Field } from './feedback'
import { accountRequest } from './public-client'

export function PublicAccount({
  kind,
  initialToken,
  locale,
}: {
  kind: 'reset' | 'verify'
  initialToken?: string
  locale: string
}) {
  const [token, setToken] = useState(initialToken)
  const [status, setStatus] = useState<
    'requested' | 'reset' | 'verified' | 'failed' | 'invalid' | 'unknown'
  >()
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) {
      return
    }
    const form = event.currentTarget
    const data = new FormData(form)
    const identifier = data.get('identifier')
    const password = data.get('password')
    if (kind === 'reset' && token && (typeof password !== 'string' || !validPassword(password))) {
      setStatus('invalid')
      return
    }
    if (kind === 'reset' && !token && (typeof identifier !== 'string' || !identifier.trim())) {
      return
    }
    const passwordField = form.elements.namedItem('password')
    if (passwordField instanceof HTMLInputElement) {
      passwordField.value = ''
    }
    submitting.current = true
    setBusy(true)
    setStatus(undefined)
    try {
      if (kind === 'verify' && token) {
        await accountRequest('/v1/auth/email-verification/confirm', { token })
        setStatus('verified')
        setToken(undefined)
      } else if (token && typeof password === 'string') {
        await accountRequest('/v1/auth/password-reset/confirm', { token, new_password: password })
        setStatus('reset')
        setToken(undefined)
      } else if (typeof identifier === 'string') {
        await accountRequest('/v1/auth/password-reset/request', { identifier: identifier.trim() })
        setStatus('requested')
      }
    } catch {
      // 一次性请求可能已处理。清除凭据，避免自动重复提交。
      setStatus(token ? 'unknown' : 'failed')
      setToken(undefined)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const finished = status === 'reset' || status === 'verified' || status === 'unknown'
  const message =
    status === 'requested'
      ? m.keylo_public_requested()
      : status === 'reset'
        ? m.keylo_public_reset_done()
        : status === 'verified'
          ? m.keylo_public_verified()
          : status === 'invalid'
            ? m.keylo_password_hint()
            : status === 'unknown'
              ? m.keylo_public_link_failed()
              : status === 'failed'
                ? m.keylo_public_unavailable()
                : undefined
  return (
    <div lang={locale} className="grid min-w-0 gap-4">
      <h1>{kind === 'verify' ? m.keylo_public_verify() : m.keylo_public_reset()}</h1>
      {message && (
        <p
          className="auth-message"
          role={
            status === 'invalid' || status === 'unknown' || status === 'failed' ? 'alert' : 'status'
          }
        >
          {message}
        </p>
      )}
      {!finished && (
        <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
          {kind === 'reset' &&
            (token ? (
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
              : token
                ? m.keylo_public_update_password()
                : m.keylo_public_send_reset()}
          </Button>
        </form>
      )}
      <a
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4"
        href="/sign-in"
      >
        {m.keylo_return_login()}
      </a>
    </div>
  )
}
