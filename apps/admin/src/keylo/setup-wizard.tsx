import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

import { type Bootstrap } from './contracts'
import { ErrorNotice, type useFeedback } from './feedback'
import { type SetupStep } from './setup-contract'
import { SetupNavigation, SetupProgress } from './setup-controls'
import { type useSetupForm } from './setup-form'
import { SetupStepFields } from './setup-step'

type WizardProps = {
  bootstrap: Bootstrap
  form: ReturnType<typeof useSetupForm>
  step: SetupStep
  steps: SetupStep[]
  index: number
  blocked: boolean
  feedback: ReturnType<typeof useFeedback>
  notInstalled: boolean
  unknown: boolean
  secret: string
  onEnable: (enabled: boolean) => void
  onCheck: () => void
  onNext: () => void
  onBack: () => void
}

export function SetupWizard({
  bootstrap,
  form,
  step,
  steps,
  index,
  blocked,
  feedback,
  notInstalled,
  unknown,
  secret,
  onEnable,
  onCheck: check,
  onNext,
  onBack,
}: WizardProps) {
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{m.keylo_setup_title()}</h1>
      </header>
      <div className="content-indent grid min-w-0 gap-5">
        <p className="text-muted-foreground text-sm leading-relaxed">{m.keylo_setup_intro()}</p>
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
              onNext()
            }}
          >
            <fieldset
              disabled={feedback.busy || Boolean(feedback.seconds)}
              className="grid min-w-0 gap-4"
            >
              <SetupProgress steps={steps} index={index} />
              <SetupStepFields
                step={step}
                bootstrap={bootstrap}
                form={form}
                secret={secret}
                onEnable={onEnable}
              />
              <SetupNavigation
                index={index}
                total={steps.length}
                blocked={blocked}
                busy={feedback.busy}
                onCheck={check}
                onBack={onBack}
              />
            </fieldset>
          </form>
        )}
      </div>
    </div>
  )
}
