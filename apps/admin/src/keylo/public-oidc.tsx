import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { KeyloError, keyloClient } from './client'
import { type PendingVerification } from './contracts'
import { codeProps, Field, usernameProps } from './feedback'
import { readOidc, type OidcStep } from './public-client'
import { PublicConsent } from './public-consent'
import { publishSessionEvent } from './session-events'

type PublicOidcError = 'load' | 'credentials' | 'code' | 'login'

function usePublicOidc(fields: [string, string][]) {
  const [step, setStep] = useState<OidcStep>()
  const [pending, setPending] = useState<PendingVerification>()
  const [error, setError] = useState<PublicOidcError>()
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await keyloClient.bootstrap(controller.signal)
      const result = await readOidc(fields, controller.signal)
      if (!controller.signal.aborted) {
        setStep(result)
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) {
        setError('load')
      }
    })
    return () => controller.abort()
  }, [fields, attempt])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) {
      return
    }
    const form = event.currentTarget
    const values = new FormData(form)
    const username = values.get('username')
    const password = values.get('password')
    const code = values.get('code')
    if (
      pending
        ? typeof code !== 'string' || !/^[0-9]{6}$/.test(code)
        : typeof username !== 'string' || !username || typeof password !== 'string' || !password
    ) {
      return
    }
    // 凭据只保留在本次提交的内存中，失败后也清空输入框。
    const secretField = form.elements.namedItem(pending ? 'code' : 'password')
    if (secretField instanceof HTMLInputElement) {
      secretField.value = ''
    }
    submitting.current = true
    setBusy(true)
    setError(undefined)
    try {
      if (pending && typeof code === 'string') {
        const session = await keyloClient.verifyLogin(pending.verification_id, code)
        publishSessionEvent('login', session.session_id)
      } else if (typeof username === 'string' && typeof password === 'string') {
        const result = await keyloClient.login({ username, password })
        if (result.kind === 'verification') {
          setPending(result)
          return
        }
        publishSessionEvent('login', result.session.session_id)
      }
      setPending(undefined)
      const result = await readOidc(fields)
      setStep(result)
      if (result.step !== 'consent') {
        setError('login')
      }
    } catch (failure) {
      setError(
        failure instanceof KeyloError && failure.status === 401
          ? pending
            ? 'code'
            : 'credentials'
          : 'login',
      )
      if (failure instanceof KeyloError && failure.status === 403) {
        setPending(undefined)
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function retry() {
    setError(undefined)
    setStep(undefined)
    setPending(undefined)
    setAttempt((value) => value + 1)
  }

  async function reauthenticate() {
    if (submitting.current) {
      return
    }
    submitting.current = true
    setBusy(true)
    setError(undefined)
    try {
      await keyloClient.bootstrap()
      const current = await readOidc(fields)
      if (current.step === 'login' && current.console_reauthentication_required) {
        // 用户确认后结束当前会话，再获取匿名浏览器的防伪令牌。
        await keyloClient.logout()
        await keyloClient.bootstrap()
        setStep(await readOidc(fields))
      } else {
        setStep(current)
      }
    } catch {
      setError('login')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return { step, pending, error, busy, submit, retry, reauthenticate }
}

export function PublicOidc({ fields, locale }: { fields: [string, string][]; locale: string }) {
  const { step, pending, error, busy, submit, retry, reauthenticate } = usePublicOidc(fields)

  if (!step && error === 'load') {
    return (
      <div className="grid gap-4">
        <h1>{m.keylo_public_authorize()}</h1>
        <div className="content-indent grid gap-4">
          <p role="alert" className="auth-message">
            {m.keylo_public_unavailable()}
          </p>
          <Button onClick={retry}>{m.keylo_retry()}</Button>
        </div>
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
      <h1>{pending ? m.keylo_verify_title() : m.keylo_public_authorize()}</h1>
      <div className="content-indent grid gap-4">
        <section className="border-border bg-muted/35 grid gap-1 rounded-lg border p-3.5">
          <p className="font-medium wrap-anywhere">{step.client_name}</p>
          <p className="content-indent text-muted-foreground text-sm wrap-anywhere">
            {m.keylo_public_scopes()} · {step.scope}
          </p>
        </section>
        {step.step === 'consent' ? (
          <PublicConsent fields={fields} csrf={step.console_csrf_token} />
        ) : step.console_reauthentication_required ? (
          <div className="grid gap-3">
            <p>{m.keylo_public_reauthentication()}</p>
            {error && <p role="alert">{m.keylo_public_unavailable()}</p>}
            <Button disabled={busy} onClick={() => void reauthenticate()}>
              {m.keylo_public_reauthenticate()}
            </Button>
          </div>
        ) : (
          <PublicOidcCredentials
            pending={pending}
            error={error}
            busy={busy}
            submit={submit}
            retry={retry}
          />
        )}
      </div>
    </div>
  )
}

function PublicOidcCredentials({
  pending,
  error,
  busy,
  submit,
  retry,
}: {
  pending?: PendingVerification
  error?: PublicOidcError
  busy: boolean
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>
  retry: () => void
}) {
  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      {pending ? (
        <>
          <p className="text-muted-foreground text-sm">{m.keylo_verify_hint()}</p>
          <Field name="code" label={m.keylo_code()} {...codeProps} required />
        </>
      ) : (
        <>
          <Field name="username" label={m.keylo_username()} {...usernameProps} required />
          <Field
            name="password"
            label={m.keylo_password()}
            type="password"
            autoComplete="current-password"
            required
          />
        </>
      )}
      {error && (
        <p role="alert" className="auth-message">
          {error === 'credentials'
            ? m.keylo_public_credentials()
            : error === 'code'
              ? m.keylo_bad_code()
              : m.keylo_public_unavailable()}
        </p>
      )}
      {error === 'login' && (
        <Button type="button" variant="outline" onClick={retry}>
          {m.keylo_retry()}
        </Button>
      )}
      <Button type="submit" disabled={busy}>
        {pending ? m.keylo_verify_login() : m.keylo_public_sign_in()}
      </Button>
      {pending ? (
        <Button type="button" variant="outline" onClick={retry}>
          {m.keylo_return_login()}
        </Button>
      ) : (
        <a
          className="text-muted-foreground hover:text-foreground w-fit text-sm underline underline-offset-4"
          href="/account/password-reset"
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.keylo_public_forgot()}
        </a>
      )}
    </form>
  )
}
