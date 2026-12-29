import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState, type RefObject } from 'react'

import {
  platformCertificateRevocationSchema,
  type PlatformCertificateRevocation,
} from './platform-certificate-contracts'

/** 原因仅在表单和当前请求中使用。取消或提交后清除输入。 */
export function CertificateRevocationForm({
  certificateId,
  cancelRef,
  busy,
  onSubmit,
  onCancel,
}: {
  certificateId: string
  cancelRef: RefObject<HTMLButtonElement | null>
  busy: boolean
  onSubmit: (input: PlatformCertificateRevocation) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const [invalid, setInvalid] = useState(false)
  function submit() {
    const parsed = platformCertificateRevocationSchema.safeParse({ reason })
    if (!parsed.success) {
      setInvalid(true)
      return
    }
    setReason('')
    setInvalid(false)
    onSubmit(parsed.data)
  }
  return (
    <form
      className="border-border grid gap-3 rounded-xl border p-4"
      noValidate
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <p className="font-medium wrap-anywhere">
        {m.keylo_certificates_revoke_target({ id: certificateId })}
      </p>
      <p className="text-muted-foreground text-sm">{m.keylo_certificates_revoke_effect()}</p>
      <label htmlFor="certificate-revoke-reason" className="text-sm font-medium">
        {m.keylo_certificates_revoke_reason()}
      </label>
      <textarea
        id="certificate-revoke-reason"
        className="border-input bg-background min-h-24 rounded-md border p-2 text-sm"
        value={reason}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby="certificate-revoke-hint"
        onChange={(event) => {
          setReason(event.target.value)
          setInvalid(false)
        }}
      />
      <p
        id="certificate-revoke-hint"
        className={invalid ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
        role={invalid ? 'alert' : undefined}
      >
        {invalid
          ? m.keylo_certificates_revoke_reason_invalid()
          : m.keylo_certificates_revoke_reason_hint()}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={busy}>
          {m.keylo_certificates_confirm_revoke()}
        </Button>
        <Button ref={cancelRef} type="button" variant="outline" onClick={onCancel}>
          {m.keylo_cancel()}
        </Button>
      </div>
    </form>
  )
}
