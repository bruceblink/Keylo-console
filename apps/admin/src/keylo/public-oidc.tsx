import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { loginOidc, PublicRequestError, readOidc, type OidcStep } from './public-client'
import { PublicConsent } from './public-consent'

export function PublicOidc({ fields, locale }: { fields: [string, string][]; locale: string }) {
  const [step, setStep] = useState<OidcStep>()
  const [error, setError] = useState<'load' | 'credentials' | 'login'>()
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    void readOidc(fields, controller.signal)
      .then(setStep)
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('load')
        }
      })
    return () => controller.abort()
  }, [fields, attempt])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) {
      return
    }
    const form = event.currentTarget
    const values = new FormData(form)
    const username = values.get('username')
    const password = values.get('password')
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return
    }
    const passwordField = form.elements.namedItem('password')
    if (passwordField instanceof HTMLInputElement) {
      passwordField.value = ''
    }
    submitting.current = true
    setBusy(true)
    setError(undefined)
    try {
      setStep(await loginOidc(fields, username, password))
    } catch (failure) {
      setError(
        failure instanceof PublicRequestError && failure.status === 401 ? 'credentials' : 'login',
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  if (!step && error === 'load') {
    return (
      <div className="grid gap-4">
        <h1 className="text-xl font-semibold">{m.keylo_public_authorize()}</h1>
        <p role="alert">{m.keylo_public_unavailable()}</p>
        <Button
          onClick={() => {
            setError(undefined)
            setAttempt((n) => n + 1)
          }}
        >
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  if (!step) {
    return (
      <p role="status" className="text-center">
        {m.keylo_loading()}
      </p>
    )
  }
  return (
    <div lang={locale} className="grid min-w-0 gap-4">
      <h1 className="text-2xl font-semibold wrap-anywhere">{m.keylo_public_authorize()}</h1>
      <p className="text-muted-foreground wrap-anywhere">{step.client_name}</p>
      <p className="text-sm wrap-anywhere">
        {m.keylo_public_scopes()} {step.scope}
      </p>
      {step.step === 'login' ? (
        <form className="grid gap-3" onSubmit={(event) => void login(event)}>
          <label className="grid gap-1.5 text-sm">
            {m.keylo_username()}
            <Input name="username" autoComplete="username" required />
          </label>
          <label className="grid gap-1.5 text-sm">
            {m.keylo_password()}
            <Input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error === 'credentials'
                ? m.keylo_public_credentials()
                : m.keylo_public_unavailable()}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {m.keylo_public_sign_in()}
          </Button>
          <a
            className="text-primary text-sm underline"
            href="/account/password-reset"
            target="_blank"
            rel="noopener noreferrer"
          >
            {m.keylo_public_forgot()}
          </a>
        </form>
      ) : (
        <PublicConsent fields={fields} />
      )}
    </div>
  )
}
