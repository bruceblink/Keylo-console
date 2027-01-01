import { QrCodeSvg } from '@/components/qr-code-svg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { type FormEventHandler } from 'react'

import { type AccountTotpEnrollment } from './account-totp-contracts'
import { codeProps, ErrorNotice } from './feedback'

export function RebindForm({
  currentUsername,
  username,
  setUsername,
  password,
  setPassword,
  proof,
  setProof,
  enrollment,
  visible,
  error,
  notice,
  busy,
  submit,
  onCancel,
}: {
  currentUsername?: string
  username: string
  setUsername: (value: string) => void
  password: string
  setPassword: (value: string) => void
  proof: string
  setProof: (value: string) => void
  enrollment?: AccountTotpEnrollment
  visible: boolean
  error: unknown
  notice?: 'expired' | 'unknown'
  busy: boolean
  submit: FormEventHandler<HTMLFormElement>
  onCancel: () => void
}) {
  return (
    <form method="post" className="grid min-w-0 gap-3" onSubmit={submit}>
      <h2 className="font-medium">{m.keylo_totp_rebind()}</h2>
      <div className="content-indent grid min-w-0 gap-3">
        <ErrorNotice error={error} />
        {notice && (
          <p role="alert">
            {notice === 'expired' ? m.keylo_totp_rebind_expired() : m.keylo_totp_rebind_unknown()}
          </p>
        )}
        {!currentUsername && !enrollment && (
          <p className="text-muted-foreground text-sm">{m.keylo_totp_rebind_intro()}</p>
        )}
        {enrollment && visible && (
          <>
            <p className="text-muted-foreground text-sm">{m.keylo_totp_scan()}</p>
            <div className="bg-card w-fit max-w-full rounded-xl border p-2">
              <QrCodeSvg className="h-auto max-w-full" value={enrollment.provisioning_uri} />
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer underline">
                {m.settings_secret_manual_entry()}
              </summary>
              <code className="bg-muted mt-2 block w-fit max-w-full rounded-md border px-3 py-2 break-all select-all">
                {enrollment.secret}
              </code>
            </details>
          </>
        )}
        {!enrollment && !currentUsername && (
          <label className="grid gap-1.5 text-sm">
            {m.keylo_username()}
            <Input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>
        )}
        {!enrollment && (
          <label className="grid gap-1.5 text-sm">
            {m.keylo_totp_password()}
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
        )}
        <label className="grid gap-1.5 text-sm">
          {enrollment || currentUsername ? m.keylo_code() : m.keylo_totp_recovery_code()}
          <Input
            {...(enrollment || currentUsername ? codeProps : { autoComplete: 'off' })}
            value={proof}
            onChange={(event) => setProof(event.target.value)}
            required
          />
        </label>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="submit"
            className="h-auto min-h-9 max-w-full whitespace-normal"
            disabled={busy}
          >
            {enrollment ? m.keylo_totp_rebind_confirm() : m.keylo_totp_rebind_start()}
          </Button>
          <Button
            type="button"
            className="h-auto min-h-9 max-w-full whitespace-normal"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
          >
            {m.keylo_cancel()}
          </Button>
        </div>
      </div>
    </form>
  )
}
