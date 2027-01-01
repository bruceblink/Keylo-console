import { useRef, useState } from 'react'

import { type AccountTotpEnrollment, type AccountTotpStatus } from './account-totp-contracts'
import { useTotpEffects } from './account-totp-effects'
import { createTotpSubmit } from './account-totp-submit'
import { expireSession } from './session-actions'
import { publishSessionEvent } from './session-events'
import { useKeylo } from './store'

export function useTotpController(close: () => void) {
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
  const [mode, setMode] = useState<'default' | 'recovery' | 'rebind'>('default')
  const [remaining, setRemaining] = useState<number>()
  const [recoveryAvailable, setRecoveryAvailable] = useState(true)
  const [codes, setCodes] = useState<{ values: string[]; signOut: boolean }>()
  const [lostCodes, setLostCodes] = useState(false)
  const request = useRef<AbortController | undefined>(undefined)
  const version = useKeylo((state) => state.scopeVersion)
  const sessionId = useKeylo((state) => state.session?.session_id)
  const username = useKeylo((state) => state.session?.user.name)

  useTotpEffects({
    status,
    enrollment,
    deadline,
    attempt,
    sessionId,
    request,
    close,
    setStatus,
    setError,
    setRemaining,
    setRecoveryAvailable,
    setVisible,
    setPassword,
    setCode,
    setEnrollment,
    setBusy,
    setExpired,
  })
  const submit = createTotpSubmit({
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
    setDeadline,
    setPassword,
    setCode,
    setError,
    setExpired,
    setBusy,
    setCodes,
    setMode,
    setLostCodes,
  })

  function finishCodes(discarded: boolean) {
    const signOut = codes?.signOut
    setCodes(undefined)
    if (signOut) {
      publishSessionEvent('logout', sessionId)
      void expireSession(sessionId, false, discarded ? 'unknown' : 'enabled')
    } else {
      setRemaining(discarded ? undefined : 10)
      setLostCodes(discarded)
      setMode('default')
    }
  }
  return {
    status,
    enrollment,
    password,
    code,
    error,
    expired,
    visible,
    busy,
    mode,
    remaining,
    recoveryAvailable,
    codes,
    lostCodes,
    sessionId,
    username,
    setMode,
    setError,
    setAttempt,
    attempt,
    setPassword,
    setCode,
    submit,
    finishCodes,
  }
}
