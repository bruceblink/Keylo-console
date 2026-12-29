import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useRef, useState } from 'react'

/** 状态变更须先显示影响，再由用户确认。取消不发送请求。 */
export function PlatformChangeConfirmation({
  title,
  effect,
  triggerLabel,
  confirmLabel,
  variant = 'destructive',
  busy,
  onOpen,
  onConfirm,
}: {
  title: string
  effect: string
  triggerLabel: string
  confirmLabel: string
  variant?: 'default' | 'destructive'
  busy: boolean
  onOpen: () => void
  onConfirm: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  if (!confirming) {
    return (
      <Button
        ref={trigger}
        type="button"
        variant={variant}
        disabled={busy}
        onClick={() => {
          onOpen()
          setConfirming(true)
          requestAnimationFrame(() => cancel.current?.focus())
        }}
      >
        {triggerLabel}
      </Button>
    )
  }
  return (
    <section className="border-border grid gap-3 rounded-xl border p-4">
      <p className="font-medium wrap-anywhere">{title}</p>
      <p className="text-muted-foreground text-sm">{effect}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={variant}
          disabled={busy}
          onClick={() => {
            setConfirming(false)
            onConfirm()
          }}
        >
          {confirmLabel}
        </Button>
        <Button
          ref={cancel}
          type="button"
          variant="outline"
          onClick={() => {
            setConfirming(false)
            requestAnimationFrame(() => trigger.current?.focus())
          }}
        >
          {m.keylo_cancel()}
        </Button>
      </div>
    </section>
  )
}
