import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState, type RefObject } from 'react'

import {
  platformWorkloadIdentityStatusUpdateSchema,
  type PlatformWorkloadIdentity,
  type PlatformWorkloadIdentityStatusUpdate,
} from './platform-workload-identity-contracts'

/** 原因只在当前表单和写入请求中使用。取消或提交后清除。 */
export function WorkloadIdentityStatusForm({
  binding,
  status,
  cancelRef,
  busy,
  onSubmit,
  onCancel,
}: {
  binding: PlatformWorkloadIdentity
  status: PlatformWorkloadIdentityStatusUpdate['status']
  cancelRef: RefObject<HTMLButtonElement | null>
  busy: boolean
  onSubmit: (input: PlatformWorkloadIdentityStatusUpdate) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const [invalid, setInvalid] = useState(false)
  const disabling = status === 'disabled'
  function submit() {
    const parsed = platformWorkloadIdentityStatusUpdateSchema.safeParse(
      reason === '' ? { status } : { status, reason },
    )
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
        {disabling
          ? m.keylo_workload_identities_confirm_disable()
          : m.keylo_workload_identities_confirm_revoke()}
      </p>
      <dl className="grid gap-2 text-sm wrap-anywhere">
        <div>
          <dt>{m.keylo_workload_identities_binding_id()}</dt>
          <dd>{binding.id}</dd>
        </div>
        <div>
          <dt>{m.keylo_workload_identities_principal_id()}</dt>
          <dd>{binding.principal_id}</dd>
        </div>
        <div>
          <dt>{m.keylo_certificates_domain()}</dt>
          <dd>{binding.trust_domain}</dd>
        </div>
        <div>
          <dt>{m.keylo_workload_identities_path()}</dt>
          <dd>{binding.workload_path}</dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-sm">
        {disabling
          ? m.keylo_workload_identities_disable_effect()
          : m.keylo_workload_identities_revoke_effect()}
      </p>
      <label htmlFor="workload-identity-reason" className="text-sm font-medium">
        {m.keylo_workload_identities_reason()}
      </label>
      <textarea
        id="workload-identity-reason"
        className="border-input bg-background min-h-24 rounded-md border p-2 text-sm"
        value={reason}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby="workload-identity-reason-hint"
        onChange={(event) => {
          setReason(event.target.value)
          setInvalid(false)
        }}
      />
      <p
        id="workload-identity-reason-hint"
        className={invalid ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
        role={invalid ? 'alert' : undefined}
      >
        {invalid
          ? m.keylo_workload_identities_reason_invalid()
          : m.keylo_workload_identities_reason_hint()}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={busy}>
          {disabling
            ? m.keylo_workload_identities_confirm_disable()
            : m.keylo_workload_identities_confirm_revoke()}
        </Button>
        <Button ref={cancelRef} type="button" variant="outline" onClick={onCancel}>
          {m.keylo_cancel()}
        </Button>
      </div>
    </form>
  )
}
