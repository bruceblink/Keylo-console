import { QrCodeSvg } from '@/components/qr-code-svg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'

import { type AccountTotpEnrollment, type AccountTotpStatus } from './account-totp-contracts'
import { codeProps } from './feedback'

export function AccountTotpForm({
  status,
  enrollment,
  visible,
  password,
  code,
  busy,
  mode,
  setPassword,
  setCode,
  onSubmit,
  onCancel,
}: {
  status: AccountTotpStatus
  enrollment?: AccountTotpEnrollment
  visible: boolean
  password: string
  code: string
  busy: boolean
  mode: 'default' | 'recovery' | 'rebind'
  setPassword: (value: string) => void
  setCode: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
}) {
  return (
    <form
      className="grid min-w-0 gap-3"
      method="post"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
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
            : mode === 'recovery'
              ? m.keylo_recovery_codes_generate()
              : status.enabled
                ? m.keylo_totp_disable()
                : m.keylo_totp_generate()}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {enrollment ? m.keylo_totp_cancel() : m.keylo_cancel()}
        </Button>
      </div>
    </form>
  )
}
