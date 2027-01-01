import { type RefObject } from 'react'

import { type AccountTotpEnrollment } from './account-totp-contracts'
import { accountTotpRebindSchema } from './account-totp-recovery-contracts'
import { KeyloError, keyloClient } from './client'

/** 换绑提交只发送当前输入。确认结果未知时禁止自动重放。 */
export function createRebindSubmit({
  currentUsername,
  username,
  password,
  proof,
  enrollment,
  busy,
  request,
  onUnknown,
  setPassword,
  setProof,
  setError,
  setNotice,
  setBusy,
  setEnrollment,
  setCodes,
}: {
  currentUsername?: string
  username: string
  password: string
  proof: string
  enrollment?: AccountTotpEnrollment
  busy: boolean
  request: RefObject<AbortController | undefined>
  onUnknown?: () => void
  setPassword: (value: string) => void
  setProof: (value: string) => void
  setError: (value: unknown) => void
  setNotice: (value: 'expired' | 'unknown' | undefined) => void
  setBusy: (value: boolean) => void
  setEnrollment: (value: AccountTotpEnrollment | undefined) => void
  setCodes: (value: string[] | undefined) => void
}) {
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) {
      return
    }
    const input = enrollment
      ? undefined
      : {
          username: currentUsername ?? username,
          password,
          ...(currentUsername ? { code: proof } : { recovery_code: proof }),
        }
    if (input && !accountTotpRebindSchema.safeParse(input).success) {
      return
    }
    if (enrollment && !/^[0-9]{6}$/.test(proof)) {
      return
    }
    const value = proof
    setPassword('')
    setProof('')
    setError(undefined)
    setNotice(undefined)
    setBusy(true)
    const controller = new AbortController()
    request.current = controller
    void (async () => {
      try {
        if (enrollment) {
          const result = await keyloClient.confirmAccountTotpRebind(
            { enrollment_id: enrollment.enrollment_id, code: value },
            controller.signal,
          )
          if (!controller.signal.aborted) {
            setEnrollment(undefined)
            setCodes(result.recovery_codes)
          }
        } else if (input) {
          const result = await keyloClient.startAccountTotpRebind(input, controller.signal)
          if (!controller.signal.aborted) {
            setEnrollment(result)
          }
        }
      } catch (failure) {
        if (controller.signal.aborted) {
          return
        }
        if (
          enrollment &&
          (!(failure instanceof KeyloError) || failure.status === 0 || failure.status >= 500)
        ) {
          setEnrollment(undefined)
          setNotice('unknown')
          onUnknown?.()
        } else if (failure instanceof KeyloError && [409, 410].includes(failure.status)) {
          setEnrollment(undefined)
          setNotice('expired')
        } else {
          setError(failure)
        }
      } finally {
        if (!controller.signal.aborted) {
          setBusy(false)
        }
      }
    })()
  }
  return submit
}
