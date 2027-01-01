import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { AlertCircle } from 'lucide-react'
import { useEffect, useLayoutEffect, useState, type InputHTMLAttributes } from 'react'

import { KeyloError } from './client'

/** 剪贴板不可用或浏览器拒绝写入时返回失败，调用方提示手动复制。 */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

export function useFeedback() {
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [until, setUntil] = useState(0)
  const [now, setNow] = useState(Date.now)
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!until) {
      return
    }
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= until) {
        setUntil(0)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until])

  function fail(cause: unknown) {
    setError(cause)
    if (cause instanceof KeyloError) {
      if (cause.retryAfter) {
        setNow(Date.now())
        setUntil(Date.now() + cause.retryAfter * 1000)
      }
    }
  }
  function clear() {
    setError(undefined)
  }
  async function run(action: () => Promise<void>) {
    if (busy || seconds) {
      return
    }
    clear()
    setBusy(true)
    try {
      await action()
    } catch (cause) {
      fail(cause)
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, seconds, clear, run }
}

/** 查询限流按服务给出的重试时间倒计时。到期或卸载后停止计时。 */
export function useRetrySeconds(error: unknown, updatedAt: number): number {
  const until =
    error instanceof KeyloError && error.retryAfter && updatedAt > 0
      ? updatedAt + error.retryAfter * 1000
      : 0
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!until) {
      return
    }
    let timer: number
    function tick() {
      const time = Date.now()
      setNow(time)
      if (time < until) {
        timer = window.setTimeout(tick, Math.min(1000, until - time))
      }
    }
    // 缓存可能在组件挂载前已过期。立即更新时钟并停止计时。
    timer = window.setTimeout(tick, Math.min(1000, Math.max(0, until - Date.now())))
    return () => window.clearTimeout(timer)
  }, [until])
  return until ? Math.max(0, Math.ceil((until - Math.max(now, updatedAt)) / 1000)) : 0
}

function errorMessage(error: unknown) {
  if (!(error instanceof KeyloError)) {
    return m.keylo_failure()
  }
  switch (error.code) {
    case 'installation_unknown':
      return m.keylo_install_unknown()
    case 'logout_unknown':
      return m.keylo_logout_unknown()
    case 'logout_active':
      return m.keylo_logout_active()
    case 'invalid_response':
      return m.keylo_invalid_response()
    case 'network_error':
      return m.keylo_network()
    case 'timeout':
      return m.keylo_timeout()
    case 'invalid_credentials':
      return m.keylo_invalid_credentials()
    case 'last_admin':
      return m.keylo_error_last_admin()
    case 'last_platform_admin':
      return m.keylo_platform_accounts_last_platform_admin()
    case 'self_disable_forbidden':
      return m.keylo_platform_accounts_self_disable()
    case 'version_conflict':
    case 'precondition_failed':
      return m.keylo_error_version()
    case 'idempotency_conflict':
      return m.keylo_error_idempotency()
    case 'step_up_required':
      return m.keylo_error_stepup()
    case 'step_up_cancelled':
      return m.keylo_error_stepup_cancelled()
    case 'step_up_expired':
      return m.keylo_error_stepup_expired()
    case 'invitation_unavailable':
      return m.keylo_error_invitation()
    case 'account_exists':
      return m.keylo_error_account_exists()
    case 'operation_unknown':
    case 'operation_expired':
      return m.keylo_error_unknown()
    case 'job_result_removed':
      return m.keylo_job_result_removed()
    case 'not_found':
      return m.keylo_error_not_found()
    case 'unauthenticated':
      return m.keylo_expired()
    default:
      if (error.status === 429) {
        return m.keylo_rate()
      }
      if (error.status === 403) {
        return m.keylo_forbidden()
      }
      if (error.status >= 500) {
        return m.keylo_unavailable()
      }
      if (error.status === 400) {
        return m.keylo_invalid_input()
      }
      return m.keylo_failure()
  }
}

export function ErrorNotice({
  error,
  seconds = 0,
  message,
  onRetry,
}: {
  error: unknown
  seconds?: number
  message?: string
  onRetry?: () => void
}) {
  const [copy, setCopy] = useState<{ id: string; result: 'copied' | 'failed' }>()
  if (!error) {
    return null
  }
  const id =
    error instanceof KeyloError && /^[a-zA-Z0-9_-]{1,128}$/.test(error.request_id)
      ? error.request_id
      : ''
  return (
    <div
      role="alert"
      className="border-destructive/30 bg-destructive/5 text-foreground flex min-w-0 items-start gap-2.5 rounded-lg border p-3 text-sm"
    >
      <AlertCircle aria-hidden="true" className="text-destructive mt-0.5 size-4 shrink-0" />
      <div className="grid min-w-0 gap-2">
        {message !== '' && <p className="font-medium">{message ?? errorMessage(error)}</p>}
        {seconds > 0 && <p className="text-muted-foreground">{m.keylo_wait({ seconds })}</p>}
        {(id || onRetry) && (
          <div className="flex flex-wrap items-center gap-2">
            {id && (
              <>
                <span className="text-muted-foreground text-xs break-all tabular-nums">{id}</span>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 pointer-coarse:h-11"
                  onClick={() => {
                    void copyText(id).then((copied) =>
                      setCopy({ id, result: copied ? 'copied' : 'failed' }),
                    )
                  }}
                >
                  {copy?.id === id && copy.result === 'copied'
                    ? m.keylo_copied()
                    : m.keylo_copy_id()}
                </Button>
              </>
            )}
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                className="h-9 pointer-coarse:h-11"
                disabled={seconds > 0}
                onClick={onRetry}
              >
                {m.keylo_retry()}
              </Button>
            )}
          </div>
        )}
        {copy?.id === id && copy.result === 'failed' && (
          <p className="text-destructive">{m.settings_copy_failed()}</p>
        )}
      </div>
    </div>
  )
}

export function Field({
  label,
  error,
  type,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; name: string; error?: string }) {
  const id = `keylo-${props.name}`
  const accessibility = {
    id,
    'aria-invalid': Boolean(error),
    'aria-describedby':
      [props['aria-describedby'], error ? `${id}-error` : undefined].filter(Boolean).join(' ') ||
      undefined,
  }
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {type === 'password' && props.name === 'password' ? (
        <PasswordInput
          {...props}
          {...accessibility}
          className="[&_input[aria-invalid=true]]:border-destructive [&_input]:h-11 [&_input]:pe-10"
        />
      ) : (
        <Input {...props} {...accessibility} type={type} className="h-11" />
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}

export const usernameProps = {
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
  autoComplete: 'username',
} as const
export const codeProps = {
  type: 'text',
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  pattern: '[0-9]{6}',
  maxLength: 6,
} as const

/** 在字段提交到 DOM 且可用后聚焦。用户已移到其他输入框时取消请求。 */
export function useFieldFocus(initial?: string) {
  const [target, setTarget] = useState<{ name: string; previous: Element | null } | null>(
    initial ? { name: initial, previous: null } : null,
  )
  useLayoutEffect(() => {
    if (!target) {
      return
    }
    const element = document.getElementById(`keylo-${target.name}`)
    const active = document.activeElement
    if (active instanceof HTMLInputElement && active !== target.previous && active !== element) {
      setTarget(null)
      return
    }
    if (element && !element.matches(':disabled')) {
      element.focus()
      setTarget(null)
    }
  })
  return (name: string | undefined) => {
    if (name) {
      setTarget({ name, previous: document.activeElement })
    }
  }
}
