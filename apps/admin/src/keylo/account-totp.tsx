import { QrCodeSvg } from '@/components/qr-code-svg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useEffect, useRef, useState } from 'react'

import {
  accountTotpPasswordSchema,
  type AccountTotpEnrollment,
  type AccountTotpStatus,
} from './account-totp-contracts'
import { KeyloError, keyloClient } from './client'
import { codeProps, ErrorNotice } from './feedback'
import { expireSession } from './session-actions'
import { publishSessionEvent } from './session-events'
import { useKeylo } from './store'

/** 会话范围变化时卸载表单并清除密码、二维码和验证码。 */
export function AccountTotp({ locked = false }: { locked?: boolean }) {
  const version = useKeylo((state) => state.scopeVersion)
  return <TotpPanel key={version} locked={locked} />
}

function TotpPanel({ locked }: { locked: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="bg-card text-card-foreground grid min-w-0 gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight">{m.keylo_totp_title()}</h2>
        <Button
          variant="outline"
          disabled={locked}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? m.common_close() : m.keylo_totp_manage()}
        </Button>
      </div>
      {open && !locked && (
        <div className="content-indent">
          <TotpControls close={() => setOpen(false)} />
        </div>
      )}
    </section>
  )
}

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

function TotpControls({ close }: { close: () => void }) {
  const [status, setStatus] = useState<AccountTotpStatus>()
  const [enrollment, setEnrollment] = useState<AccountTotpEnrollment>()
  const [deadline, setDeadline] = useState(0)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<unknown>()
  const [expired, setExpired] = useState(false)
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const request = useRef<AbortController | undefined>(undefined)
  const version = useKeylo((state) => state.scopeVersion)
  const sessionId = useKeylo((state) => state.session?.session_id)

  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    async function load() {
      try {
        const next = await keyloClient.getAccountTotp(controller.signal)
        if (!controller.signal.aborted) {
          setStatus(next)
          setError(undefined)
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure)
          if (failure instanceof KeyloError && failure.status === 401) {
            void expireSession(sessionId, true)
          }
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      request.current?.abort()
    }
  }, [attempt, sessionId])

  useEffect(() => {
    function visibility() {
      const shown = document.visibilityState !== 'hidden'
      setVisible(shown)
      if (!shown) {
        // 切到验证器应用时保留绑定请求，隐藏密钥并清空输入框。
        setPassword('')
        setCode('')
      } else if (enrollment && Date.now() >= deadline) {
        request.current?.abort()
        setEnrollment(undefined)
        setCode('')
        setBusy(false)
        setExpired(true)
      }
    }
    function pageHide() {
      request.current?.abort()
      close()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pageHide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pageHide)
    }
  }, [close, enrollment, deadline])

  useEffect(() => {
    if (!enrollment) {
      return
    }
    const delay = Math.max(0, deadline - Date.now())
    const timer = window.setTimeout(() => {
      request.current?.abort()
      setEnrollment(undefined)
      setCode('')
      setPassword('')
      setBusy(false)
      setExpired(true)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [enrollment, deadline])

  function submit() {
    if (busy || !status || !status.available) {
      return
    }
    if (
      enrollment
        ? !/^[0-9]{6}$/.test(code)
        : !password || (status.enabled && !/^[0-9]{6}$/.test(code))
    ) {
      return
    }
    if (!enrollment && !accountTotpPasswordSchema.safeParse({ password }).success) {
      setError(new KeyloError(400, { code: 'invalid_input', message: '', request_id: '' }))
      return
    }
    const input = { password, code }
    const currentEnrollment = enrollment
    setPassword('')
    setCode('')
    setError(undefined)
    setExpired(false)
    setBusy(true)
    const controller = new AbortController()
    request.current = controller
    void perform(controller.signal)
      .catch((failure: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        setError(failure)
        if (failure instanceof KeyloError && failure.status === 409) {
          setEnrollment(undefined)
          setStatus(undefined)
        }
        if (
          failure instanceof KeyloError &&
          failure.status === 401 &&
          useKeylo.getState().scopeVersion === version
        ) {
          void expireSession(sessionId, true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBusy(false)
        }
      })

    async function perform(signal: AbortSignal) {
      if (!status) {
        return
      }
      if (!currentEnrollment && !status.enabled) {
        const next = await keyloClient.enrollAccountTotp({ password: input.password }, signal)
        if (!signal.aborted && useKeylo.getState().scopeVersion === version) {
          setDeadline(Math.min(Date.parse(next.expires_at), Date.now() + 300_000))
          setEnrollment(next)
        }
        return
      }
      if (currentEnrollment) {
        await keyloClient.verifyAccountTotp(
          { enrollment_id: currentEnrollment.enrollment_id, code: input.code },
          signal,
        )
      } else if (!status.required) {
        await keyloClient.disableAccountTotp(input, signal)
      } else {
        return
      }
      if (useKeylo.getState().scopeVersion === version) {
        publishSessionEvent('logout', sessionId)
        await expireSession(sessionId, false, currentEnrollment ? 'enabled' : 'disabled')
      }
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <ErrorNotice error={error} message={totpError(error)} />
      {!status && !error && <p role="status">{m.keylo_loading()}</p>}
      {!status && Boolean(error) && (
        <Button
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setError(undefined)
            setAttempt(attempt + 1)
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
      {expired && <p role="status">{m.keylo_totp_expired()}</p>}
      {status?.available && (enrollment || !status.enabled || !status.required) && (
        <form
          className="grid min-w-0 gap-3"
          method="post"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <p className="text-muted-foreground text-sm">{m.keylo_totp_signout_hint()}</p>
          {enrollment ? (
            <>
              <p className="text-muted-foreground text-sm">{m.keylo_totp_scan()}</p>
              {visible && (
                <>
                  <div className="bg-card w-fit max-w-full rounded-xl border p-2">
                    <QrCodeSvg value={enrollment.provisioning_uri} />
                  </div>
                  <details className="text-sm">
                    <summary className="text-muted-foreground focus-visible:ring-ring w-fit cursor-pointer underline focus-visible:ring-2">
                      {m.settings_secret_manual_entry()}
                    </summary>
                    <code className="bg-muted mt-2 block w-fit max-w-full rounded-md border px-3 py-2 break-all select-all">
                      {enrollment.secret}
                    </code>
                  </details>
                </>
              )}
            </>
          ) : (
            <div className="grid gap-1.5">
              <label htmlFor="totp-password" className="text-sm font-medium">
                {m.keylo_totp_password()}
              </label>
              <Input
                id="totp-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          {(enrollment || status.enabled) && (
            <div className="grid gap-1.5">
              <label htmlFor="totp-code" className="text-sm font-medium">
                {m.keylo_code()}
              </label>
              <Input
                id="totp-code"
                {...codeProps}
                required
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                disabled={busy}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {enrollment
                ? m.keylo_totp_verify()
                : status.enabled
                  ? m.keylo_totp_disable()
                  : m.keylo_totp_generate()}
            </Button>
            <Button type="button" variant="outline" onClick={close}>
              {enrollment ? m.keylo_totp_cancel() : m.keylo_cancel()}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
