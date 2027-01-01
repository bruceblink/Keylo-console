import { QrCodeSvg } from '@/components/qr-code-svg'
import { m } from '@/paraglide/messages.js'
import { ShieldCheck } from 'lucide-react'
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
      <div className="content-indent grid min-w-0 gap-3">
        {!available ? (
          <p className="text-muted-foreground text-sm">{m.keylo_setup_mfa_unavailable()}</p>
        ) : (
          <>
            {required ? (
              <p className="text-muted-foreground flex items-center gap-2 text-sm">
                <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
                {m.keylo_setup_mfa_required()}
              </p>
            ) : (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(secret)}
                  onChange={(event) => onEnable(event.target.checked)}
                />
                {m.keylo_setup_mfa_enable()}
              </label>
            )}
            {secret && (
              <>
                <p className="text-muted-foreground text-sm">{m.keylo_setup_mfa_hint()}</p>
                <div className="bg-card w-fit max-w-full rounded-xl border p-2">
                  <QrCodeSvg
                    className="h-auto max-w-full"
                    value={totpSetupUri(secret, site, username)}
                  />
                </div>
                <details className="text-sm">
                  <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none">
                    {m.settings_secret_manual_entry()}
                  </summary>
                  <code className="bg-muted mt-2 block w-fit max-w-full rounded-md border px-3 py-2 font-mono break-all select-all">
                    {secret}
                  </code>
                </details>
                {codeField}
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
