import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'

import { type SetupStep } from './setup-contract'

export function SetupProgress({ steps, index }: { steps: SetupStep[]; index: number }) {
  return (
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
  )
}

export function SetupNavigation({
  index,
  total,
  blocked,
  busy,
  onCheck,
  onBack,
}: {
  index: number
  total: number
  blocked: boolean
  busy: boolean
  onCheck: () => void
  onBack: () => void
}) {
  return (
    <div className="border-border flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      {index > 0 && (
        <Button type="button" variant="outline" className="h-11 px-4" onClick={onBack}>
          {m.keylo_back()}
        </Button>
      )}
      {blocked ? (
        <Button type="button" className="h-11 px-4" onClick={onCheck}>
          {m.keylo_check()}
        </Button>
      ) : (
        <Button type="submit" className="h-11 px-4">
          {busy ? m.keylo_working() : index === total - 1 ? m.keylo_install() : m.keylo_next()}
        </Button>
      )}
    </div>
  )
}
