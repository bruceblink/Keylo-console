import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { ErrorNotice } from './feedback'
import { createTotpSecret, invalidSetupFields, type SetupStep } from './setup-contract'
import { useSetupForm } from './setup-form'
import { useSetupInstallation } from './setup-installation'
import { SetupStepFields } from './setup-step'
import { ConsoleSourceLinks } from './source-links'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function SetupPage() {
  const bootstrap = useKeylo((state) => state.bootstrap!)
  const form = useSetupForm(bootstrap)
  const [step, setStep] = useState<SetupStep>('site')
  const [secret, setSecret] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [notInstalled, setNotInstalled] = useState(false)
  const { feedback, check, install } = useSetupInstallation({
    bootstrap,
    form,
    secret,
    clearSecret: () => setSecret(''),
    setStep,
    setUnknown,
    setNotInstalled,
  })
  const steps: SetupStep[] =
    bootstrap.mode === 'saas-platform'
      ? ['site', 'administrator', 'organization', 'mfa']
      : ['site', 'administrator', 'mfa']
  const index = steps.indexOf(step)
  const blocked = bootstrap.mfa_setup_required && !bootstrap.mfa_setup_available
  usePageTitle(
    `${m.keylo_setup_title()} · ${m.keylo_setup_step({ step: index + 1, total: steps.length })}`,
  )

  function next() {
    if (blocked) {
      return
    }
    const invalid = invalidSetupFields(step, form.values, Boolean(secret))
    form.markInvalid(invalid)
    if (invalid.length) {
      return form.focus(invalid[0])
    }
    feedback.clear()
    setNotInstalled(false)
    if (index === steps.length - 1) {
      return install()
    }
    const nextStep = steps[index + 1]
    if (nextStep === 'mfa' && bootstrap.mfa_setup_required && !secret) {
      setSecret(createTotpSecret())
    }
    setStep(nextStep)
    if (nextStep === 'administrator') {
      form.focus('username')
    }
  }
  function enableMfa(enabled: boolean) {
    setSecret(enabled ? createTotpSecret() : '')
    form.clearCode()
  }
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{m.keylo_setup_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.keylo_setup_intro()}</p>
      </header>
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      {notInstalled && (
        <p role="status" className="auth-message">
          {m.keylo_not_installed()}
        </p>
      )}
      {unknown ? (
        <div className="grid gap-3">
          <p>{m.keylo_install_unknown()}</p>
          <Button disabled={feedback.busy} onClick={check}>
            {m.keylo_check()}
          </Button>
        </div>
      ) : (
        <form
          method="post"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            next()
          }}
        >
          <fieldset
            disabled={feedback.busy || Boolean(feedback.seconds)}
            className="grid min-w-0 gap-4"
          >
            <legend className="text-muted-foreground mb-4 w-full text-sm" aria-live="polite">
              {m.keylo_setup_step({ step: index + 1, total: steps.length })}
              <span aria-hidden="true" className="mt-2 flex gap-1.5">
                {steps.map((item, position) => (
                  <span
                    key={item}
                    className={
                      position <= index
                        ? 'bg-primary h-1 flex-1 rounded-full'
                        : 'bg-muted h-1 flex-1 rounded-full'
                    }
                  />
                ))}
              </span>
            </legend>
            <SetupStepFields
              step={step}
              bootstrap={bootstrap}
              form={form}
              secret={secret}
              onEnable={enableMfa}
            />
            <div className="border-border flex flex-wrap items-center justify-end gap-2 border-t pt-4">
              {index > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-4"
                  onClick={() => {
                    feedback.clear()
                    setStep(steps[index - 1])
                  }}
                >
                  {m.keylo_back()}
                </Button>
              )}
              {blocked ? (
                <Button type="button" className="h-11 px-4" onClick={check}>
                  {m.keylo_check()}
                </Button>
              ) : (
                <Button type="submit" className="h-11 px-4">
                  {feedback.busy
                    ? m.keylo_working()
                    : index === steps.length - 1
                      ? m.keylo_install()
                      : m.keylo_next()}
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      <ConsoleSourceLinks className="mt-2" />
    </div>
  )
}
