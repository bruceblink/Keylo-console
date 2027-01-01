import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { LocalizedRecoveryCodes } from './recovery-codes-confirmation'
import { createTotpSecret, invalidSetupFields, type SetupStep } from './setup-contract'
import { useSetupForm } from './setup-form'
import { useSetupInstallation } from './setup-installation'
import { SetupWizard } from './setup-wizard'
import { useKeylo } from './store'
import { usePageTitle } from './title'

export function SetupPage() {
  const bootstrap = useKeylo((state) => state.bootstrap!)
  const form = useSetupForm(bootstrap)
  const [step, setStep] = useState<SetupStep>('site')
  const [secret, setSecret] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [notInstalled, setNotInstalled] = useState(false)
  const { feedback, check, install, codes, finishRecovery, discardRecovery } = useSetupInstallation(
    {
      bootstrap,
      form,
      secret,
      clearSecret: () => setSecret(''),
      setStep,
      setUnknown,
      setNotInstalled,
    },
  )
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
  if (codes) {
    return (
      <LocalizedRecoveryCodes
        codes={codes}
        onConfirm={finishRecovery}
        onDiscard={discardRecovery}
      />
    )
  }
  return (
    <SetupWizard
      bootstrap={bootstrap}
      form={form}
      step={step}
      steps={steps}
      index={index}
      blocked={blocked}
      feedback={feedback}
      notInstalled={notInstalled}
      unknown={unknown}
      secret={secret}
      onEnable={enableMfa}
      onCheck={check}
      onNext={next}
      onBack={() => {
        feedback.clear()
        setStep(steps[index - 1])
      }}
    />
  )
}
