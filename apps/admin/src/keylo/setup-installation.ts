import { KeyloError, keyloClient } from './client'
import { type Bootstrap } from './contracts'
import { useFeedback } from './feedback'
import { navigate } from './navigation'
import { installAndCheck } from './recovery'
import { setupRequest, type SetupStep } from './setup-contract'
import { fieldStep, type useSetupForm } from './setup-form'
import { useKeylo } from './store'

type SetupForm = ReturnType<typeof useSetupForm>

export function useSetupInstallation(options: {
  bootstrap: Bootstrap
  form: SetupForm
  secret: string
  clearSecret: () => void
  setStep: (step: SetupStep) => void
  setUnknown: (unknown: boolean) => void
  setNotInstalled: (notInstalled: boolean) => void
}) {
  const { bootstrap, form, secret, clearSecret, setStep, setUnknown, setNotInstalled } = options
  const setBootstrap = useKeylo((state) => state.setBootstrap)
  const feedback = useFeedback()

  function clearSecrets() {
    form.clearSecrets()
    clearSecret()
  }
  function check() {
    void feedback.run(async () => {
      const refreshed = await keyloClient.bootstrap()
      setBootstrap(refreshed)
      if (refreshed.installation === 'ready') {
        navigate('/sign-in', true)
      } else if (refreshed.installation === 'setup_required') {
        setUnknown(false)
        setNotInstalled(true)
        setStep('site')
      }
    })
  }
  function install() {
    void feedback.run(async () => {
      try {
        const result = await installAndCheck(
          keyloClient,
          setupRequest(bootstrap.mode, form.values, secret),
        )
        setBootstrap(result.bootstrap)
        clearSecrets()
        if (result.bootstrap.installation === 'ready') {
          navigate(`/sign-in?setup=${secret ? 'mfa' : 'complete'}`, true)
        } else if (result.bootstrap.installation === 'unavailable') {
          setUnknown(true)
        } else {
          setNotInstalled(true)
          setStep('site')
        }
      } catch (error) {
        if (error instanceof KeyloError) {
          const first = form.applyIssues((error.issues ?? []).map((issue) => issue.path))
          if (first) {
            setStep(fieldStep(first))
            form.focus(first)
          }
          if (error.code === 'installation_unknown') {
            clearSecrets()
            setUnknown(true)
          } else if (error.status === 403) {
            clearSecrets()
            setStep('site')
            setBootstrap(await keyloClient.bootstrap())
            form.focus('installation_credential')
          }
        }
        throw error
      }
    })
  }
  return { feedback, check, install }
}
