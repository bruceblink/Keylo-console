import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useEffect, useState } from 'react'

type Labels = {
  title: string
  instruction: string
  acknowledge: string
  confirm: string
  hidden: string
}

export function LocalizedRecoveryCodes(props: {
  codes: string[]
  onConfirm: () => void
  onDiscard: () => void
}) {
  return (
    <RecoveryCodesConfirmation
      {...props}
      labels={{
        title: m.keylo_recovery_codes_title(),
        instruction: m.keylo_recovery_codes_instruction(),
        acknowledge: m.keylo_recovery_codes_acknowledge(),
        confirm: m.keylo_recovery_codes_continue(),
        hidden: m.keylo_recovery_codes_hidden(),
      }}
    />
  )
}

/** 恢复码只在当前页面内存中展示。调用方在确认或页面离开时清除码组。 */
export function RecoveryCodesConfirmation({
  codes,
  labels,
  onConfirm,
  onDiscard,
}: {
  codes: string[]
  labels: Labels
  onConfirm: () => void
  onDiscard: () => void
}) {
  const [acknowledged, setAcknowledged] = useState(false)
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')

  useEffect(() => {
    function visibility() {
      setVisible(document.visibilityState !== 'hidden')
    }
    function pageHide() {
      setVisible(false)
      setAcknowledged(false)
      onDiscard()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pageHide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pageHide)
    }
  }, [onDiscard])

  return (
    <section className="grid min-w-0 gap-4" aria-label={labels.title}>
      <h2 className="text-lg font-semibold">{labels.title}</h2>
      <div className="content-indent grid min-w-0 gap-4">
        <p className="text-muted-foreground text-sm leading-relaxed wrap-anywhere">
          {labels.instruction}
        </p>
        {visible ? (
          <ol className="bg-card grid min-w-0 gap-1 rounded-md border p-2 font-mono text-sm tabular-nums sm:p-3">
            {codes.map((code, index) => (
              <li key={index} className="min-w-0 wrap-anywhere select-text">
                {code}
              </li>
            ))}
          </ol>
        ) : (
          <p role="status">{labels.hidden}</p>
        )}
        <label className="flex min-w-0 items-start gap-2 text-sm leading-relaxed">
          <input
            type="checkbox"
            className="accent-primary mt-0.5 size-4 shrink-0"
            checked={acknowledged}
            disabled={!visible}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <span>{labels.acknowledge}</span>
        </label>
        <Button
          type="button"
          className="h-auto min-h-9 max-w-full justify-self-start text-left whitespace-normal"
          disabled={!visible || !acknowledged}
          onClick={onConfirm}
        >
          {labels.confirm}
        </Button>
      </div>
    </section>
  )
}
