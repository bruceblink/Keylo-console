import { QrCodeSvg } from '@/components/qr-code-svg'
import { m } from '@/paraglide/messages.js'
import { type ReactNode } from 'react'

import { totpSetupUri } from './setup-contract'

export function SetupMfa({
  secret,
  site,
  username,
  available,
  required,
  onEnable,
  codeField,
}: {
  secret: string
  site: string
  username: string
  available: boolean
  required: boolean
  onEnable: (enabled: boolean) => void
  codeField: ReactNode
}) {
  return (
    <section className="grid gap-3">
      <h2 className="font-medium">{m.keylo_setup_mfa()}</h2>
      {!available ? (
        <p className="text-muted-foreground text-sm">{m.keylo_setup_mfa_unavailable()}</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(secret)}
              disabled={required}
              onChange={(event) => onEnable(event.target.checked)}
            />
            {required ? m.keylo_setup_mfa_required() : m.keylo_setup_mfa_enable()}
          </label>
          {secret && (
            <>
              <p className="text-muted-foreground text-sm">{m.keylo_setup_mfa_hint()}</p>
              <div className="w-fit rounded-lg border bg-white p-2">
                <QrCodeSvg value={totpSetupUri(secret, site, username)} />
              </div>
              <code className="text-sm break-all">{secret}</code>
              {codeField}
            </>
          )}
        </>
      )}
    </section>
  )
}
