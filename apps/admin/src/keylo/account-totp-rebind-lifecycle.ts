import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'

import { type AccountTotpEnrollment } from './account-totp-contracts'

type Setter<T> = Dispatch<SetStateAction<T>>

/** 切到后台时隐藏凭据。离开页面或登记到期时取消请求并清除敏感状态。 */
export function useRebindLifecycle({
  enrollment,
  request,
  setPassword,
  setProof,
  setEnrollment,
  setCodes,
  setNotice,
  setBusy,
}: {
  enrollment: AccountTotpEnrollment | undefined
  request: RefObject<AbortController | undefined>
  setPassword: Setter<string>
  setProof: Setter<string>
  setEnrollment: Setter<AccountTotpEnrollment | undefined>
  setCodes: Setter<string[] | undefined>
  setNotice: Setter<'expired' | 'unknown' | undefined>
  setBusy: Setter<boolean>
}) {
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')

  useEffect(() => {
    function visibility() {
      const shown = document.visibilityState !== 'hidden'
      setVisible(shown)
      if (!shown) {
        setPassword('')
        setProof('')
      }
    }
    function pageHide() {
      request.current?.abort()
      setPassword('')
      setProof('')
      setEnrollment(undefined)
      setCodes(undefined)
      setNotice('unknown')
      setBusy(false)
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pageHide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pageHide)
      request.current?.abort()
    }
  }, [request, setPassword, setProof, setEnrollment, setCodes, setNotice, setBusy])

  useEffect(() => {
    if (!enrollment) {
      return
    }
    const timer = window.setTimeout(
      () => {
        request.current?.abort()
        setEnrollment(undefined)
        setProof('')
        setBusy(false)
        setNotice('expired')
      },
      Math.max(0, Math.min(Date.parse(enrollment.expires_at) - Date.now(), 300_000)),
    )
    return () => window.clearTimeout(timer)
  }, [enrollment, request, setEnrollment, setProof, setBusy, setNotice])

  return visible
}
