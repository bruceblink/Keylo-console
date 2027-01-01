import { useEffect, type RefObject } from 'react'

import { type AccountTotpEnrollment, type AccountTotpStatus } from './account-totp-contracts'
import { KeyloError, keyloClient } from './client'
import { expireSession } from './session-actions'

type TotpEffects = {
  status?: AccountTotpStatus
  enrollment?: AccountTotpEnrollment
  deadline: number
  attempt: number
  sessionId?: string
  request: RefObject<AbortController | undefined>
  close: () => void
  setStatus: (value: AccountTotpStatus | undefined) => void
  setError: (value: unknown) => void
  setRemaining: (value: number | undefined) => void
  setRecoveryAvailable: (value: boolean) => void
  setVisible: (value: boolean) => void
  setPassword: (value: string) => void
  setCode: (value: string) => void
  setEnrollment: (value: AccountTotpEnrollment | undefined) => void
  setBusy: (value: boolean) => void
  setExpired: (value: boolean) => void
}

/** 按会话读取状态。页面离开、后台切换和登记过期时清理敏感输入。 */
export function useTotpEffects(context: TotpEffects) {
  const {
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
  } = context
  useEffect(() => {
    if (!status?.enabled) {
      return
    }
    const controller = new AbortController()
    void keyloClient.getAccountTotpRecoveryCount(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) {
          setRemaining(value.remaining)
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setRecoveryAvailable(false)
        }
      },
    )
    return () => controller.abort()
  }, [status?.enabled])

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
}
