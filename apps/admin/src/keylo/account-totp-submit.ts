import { type RefObject } from 'react'

import {
  accountTotpPasswordSchema,
  type AccountTotpEnrollment,
  type AccountTotpStatus,
} from './account-totp-contracts'
import { KeyloError, keyloClient } from './client'
import { expireSession } from './session-actions'
import { publishSessionEvent } from './session-events'
import { useKeylo } from './store'

type TotpSubmitContext = {
  status?: AccountTotpStatus
  enrollment?: AccountTotpEnrollment
  password: string
  code: string
  busy: boolean
  mode: 'default' | 'recovery' | 'rebind'
  request: RefObject<AbortController | undefined>
  version: number
  sessionId?: string
  setStatus: (value: AccountTotpStatus | undefined) => void
  setEnrollment: (value: AccountTotpEnrollment | undefined) => void
  setDeadline: (value: number) => void
  setPassword: (value: string) => void
  setCode: (value: string) => void
  setError: (value: unknown) => void
  setExpired: (value: boolean) => void
  setBusy: (value: boolean) => void
  setCodes: (value: { values: string[]; signOut: boolean }) => void
  setMode: (value: 'default' | 'recovery' | 'rebind') => void
  setLostCodes: (value: boolean) => void
}

/** 仅在当前会话范围内接收结果。写入结果未知时不自动重放。 */
export function createTotpSubmit(context: TotpSubmitContext) {
  const {
    status,
    enrollment,
    password,
    code,
    busy,
    mode,
    request,
    version,
    sessionId,
    setStatus,
    setEnrollment,
    setPassword,
    setCode,
    setError,
    setExpired,
    setBusy,
    setMode,
    setLostCodes,
  } = context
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
    void performTotpAction(context, input, controller.signal)
      .catch((failure: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (
          (currentEnrollment || mode === 'recovery') &&
          (!(failure instanceof KeyloError) || failure.status === 0 || failure.status >= 500)
        ) {
          setEnrollment(undefined)
          if (currentEnrollment) {
            publishSessionEvent('logout', sessionId)
            void expireSession(sessionId, false, 'unknown')
          } else {
            setLostCodes(true)
            setMode('default')
          }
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
  }
  return submit
}

async function performTotpAction(
  context: TotpSubmitContext,
  input: { password: string; code: string },
  signal: AbortSignal,
) {
  const {
    status,
    enrollment: currentEnrollment,
    mode,
    version,
    sessionId,
    setDeadline,
    setEnrollment,
    setCodes,
  } = context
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
    const result = await keyloClient.enableAccountTotp(
      {
        enrollment_id: currentEnrollment.enrollment_id,
        code: input.code,
        recovery_codes: true,
      },
      signal,
    )
    if (!signal.aborted && useKeylo.getState().scopeVersion === version) {
      setEnrollment(undefined)
      setCodes({ values: result.recovery_codes, signOut: true })
    }
    return
  } else if (mode === 'recovery') {
    const result = await keyloClient.regenerateAccountTotpRecoveryCodes(input, signal)
    if (!signal.aborted && useKeylo.getState().scopeVersion === version) {
      setCodes({ values: result.recovery_codes, signOut: false })
    }
    return
  } else if (!status.required) {
    await keyloClient.disableAccountTotp(input, signal)
  } else {
    return
  }
  if (useKeylo.getState().scopeVersion === version) {
    publishSessionEvent('logout', sessionId)
    await expireSession(sessionId, false, 'disabled')
  }
}
