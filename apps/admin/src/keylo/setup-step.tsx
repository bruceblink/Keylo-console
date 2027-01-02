import { m } from '@/paraglide/messages.js'

import { type Bootstrap } from './contracts'
import { codeProps, usernameProps } from './feedback'
import { type SetupStep } from './setup-contract'
import { type useSetupForm } from './setup-form'
import { SetupMfa } from './setup-mfa'

function modeLabel(mode: Bootstrap['mode']) {
  switch (mode) {
    case 'standalone-admin':
      return m.keylo_setup_mode_admin()
    case 'standalone-iam':
      return m.keylo_setup_mode_iam()
    case 'saas-platform':
      return m.keylo_setup_mode_saas()
    case 'standalone-pki':
      return m.keylo_setup_mode_pki()
  }
}

function Environment({ bootstrap }: { bootstrap: Bootstrap }) {
  const mfa = !bootstrap.mfa_setup_available
    ? m.keylo_setup_mfa_unavailable()
    : bootstrap.mfa_setup_required
      ? m.keylo_setup_mfa_required()
      : m.keylo_setup_mfa_available()
  return (
    <section className="border-border bg-muted/30 grid gap-1 rounded-lg border p-3 text-sm">
      <h2 className="font-medium">{m.keylo_setup_environment()}</h2>
      <div className="content-indent grid min-w-0 gap-1">
        <p>
          {m.keylo_setup_mode()}: {modeLabel(bootstrap.mode)}
        </p>
        <p>{m.keylo_setup_available()}</p>
        <p>{mfa}</p>
      </div>
    </section>
  )
}

export function SetupStepFields({
  step,
  bootstrap,
  form,
  secret,
  onEnable,
}: {
  step: SetupStep
  bootstrap: Bootstrap
  form: ReturnType<typeof useSetupForm>
  secret: string
  onEnable: (enabled: boolean) => void
}) {
  const { field, values } = form
  switch (step) {
    case 'site':
      return (
        <>
          <Environment bootstrap={bootstrap} />
          {field('installation_credential', m.keylo_credential(), {
            type: 'password',
            autoComplete: 'off',
            required: true,
          })}
          {field('site_name', m.keylo_setup_site_name(), {
            required: true,
            'aria-describedby': bootstrap.mode === 'saas-platform' ? 'operator-hint' : undefined,
          })}
          {bootstrap.mode === 'saas-platform' && (
            <p id="operator-hint" className="text-muted-foreground text-sm">
              {m.keylo_setup_operator_hint()}
            </p>
          )}
          {field('public_url', m.keylo_setup_public_url(), {
            type: 'url',
            required: true,
            readOnly: Boolean(bootstrap.public_url),
          })}
        </>
      )
    case 'administrator':
      return (
        <>
          <h2 className="font-medium">{m.keylo_setup_platform_admin()}</h2>
          <div className="content-indent grid min-w-0 gap-3">
            {field('username', m.keylo_admin_username(), { ...usernameProps, required: true })}
            {field('password', m.keylo_admin_password(), {
              type: 'password',
              autoComplete: 'new-password',
              required: true,
              'aria-describedby': 'keylo-password-hint',
            })}
            <p id="keylo-password-hint" className="text-muted-foreground text-xs">
              {m.keylo_password_hint()}
            </p>
          </div>
        </>
      )
    case 'mfa':
      return (
        <SetupMfa
          secret={secret}
          site={values.site_name}
          username={values.username}
          available={bootstrap.mfa_setup_available}
          required={bootstrap.mfa_setup_required}
          onEnable={onEnable}
          codeField={field('code', m.keylo_code(), { ...codeProps, required: Boolean(secret) })}
        />
      )
  }
}
