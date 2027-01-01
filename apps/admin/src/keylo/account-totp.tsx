import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { useTotpController } from './account-totp-controller'
import { AccountTotpForm } from './account-totp-form'
import { AccountTotpRebind } from './account-totp-rebind'
import { TotpStatusSummary } from './account-totp-status-summary'
import { LocalizedRecoveryCodes } from './recovery-codes-confirmation'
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
        {!open && (
          <Button
            variant="outline"
            disabled={locked}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {m.keylo_totp_manage()}
          </Button>
        )}
      </div>
      {open && !locked && (
        <div className="content-indent">
          <TotpControls close={() => setOpen(false)} />
        </div>
      )}
    </section>
  )
}

function TotpControls({ close }: { close: () => void }) {
  const {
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
  } = useTotpController(close)
  if (codes) {
    return (
      <LocalizedRecoveryCodes
        codes={codes.values}
        onConfirm={() => finishCodes(false)}
        onDiscard={() => finishCodes(true)}
      />
    )
  }
  if (mode === 'rebind' && username) {
    return (
      <AccountTotpRebind
        username={username}
        onCancel={() => setMode('default')}
        onUnknown={() => {
          publishSessionEvent('logout', sessionId)
          void expireSession(sessionId, false, 'unknown')
        }}
        onComplete={() => {
          publishSessionEvent('logout', sessionId)
          void expireSession(sessionId, false, 'enabled')
        }}
      />
    )
  }

  return (
    <div className="grid min-w-0 gap-3">
      <TotpStatusSummary
        status={status}
        error={error}
        lostCodes={lostCodes}
        remaining={remaining}
        recoveryAvailable={recoveryAvailable}
        mode={mode}
        expired={expired}
        username={username}
        onMode={setMode}
        onRetry={() => {
          setError(undefined)
          setAttempt(attempt + 1)
        }}
      />
      {status?.available &&
        (enrollment || !status.enabled || !status.required || mode === 'recovery') && (
          <AccountTotpForm
            status={status}
            enrollment={enrollment}
            visible={visible}
            password={password}
            code={code}
            busy={busy}
            mode={mode}
            setPassword={setPassword}
            setCode={setCode}
            onSubmit={submit}
            onCancel={() => {
              if (mode === 'recovery') {
                setMode('default')
                setPassword('')
                setCode('')
              } else {
                close()
              }
            }}
          />
        )}
      {(!status?.available || (status.enabled && status.required && mode === 'default')) && (
        <Button type="button" variant="outline" onClick={close}>
          {m.common_close()}
        </Button>
      )}
    </div>
  )
}
