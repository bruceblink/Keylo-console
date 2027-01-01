import { useRef, useState } from 'react'

import { type AccountTotpEnrollment } from './account-totp-contracts'
import { RebindForm } from './account-totp-rebind-form'
import { useRebindLifecycle } from './account-totp-rebind-lifecycle'
import { createRebindSubmit } from './account-totp-rebind-submit'
import { LocalizedRecoveryCodes } from './recovery-codes-confirmation'

function RebindCodes({
  codes,
  clear,
  onComplete,
  onUnknown,
}: {
  codes: string[]
  clear: (unknown: boolean) => void
  onComplete: () => void
  onUnknown?: () => void
}) {
  return (
    <LocalizedRecoveryCodes
      codes={codes}
      onConfirm={() => {
        clear(false)
        onComplete()
      }}
      onDiscard={() => {
        clear(true)
        onUnknown?.()
      }}
    />
  )
}

/** 换绑只建立短时登记。成功后先展示新恢复码，再结束原会话。 */
export function AccountTotpRebind({
  username: currentUsername,
  onCancel,
  onComplete,
  onUnknown,
}: {
  username?: string
  onCancel: () => void
  onComplete: () => void
  onUnknown?: () => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState('')
  const [enrollment, setEnrollment] = useState<AccountTotpEnrollment>()
  const [codes, setCodes] = useState<string[]>()
  const [error, setError] = useState<unknown>()
  const [notice, setNotice] = useState<'expired' | 'unknown'>()
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | undefined>(undefined)
  const visible = useRebindLifecycle({
    enrollment,
    request,
    setPassword,
    setProof,
    setEnrollment,
    setCodes,
    setNotice,
    setBusy,
  })

  const submit = createRebindSubmit({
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
  })

  if (codes) {
    return (
      <RebindCodes
        codes={codes}
        clear={(unknown) => {
          setCodes(undefined)
          if (unknown) {
            setNotice('unknown')
          }
        }}
        onComplete={onComplete}
        onUnknown={onUnknown}
      />
    )
  }
  return (
    <RebindForm
      currentUsername={currentUsername}
      username={username}
      setUsername={setUsername}
      password={password}
      setPassword={setPassword}
      proof={proof}
      setProof={setProof}
      enrollment={enrollment}
      visible={visible}
      error={error}
      notice={notice}
      busy={busy}
      submit={submit}
      onCancel={onCancel}
    />
  )
}
