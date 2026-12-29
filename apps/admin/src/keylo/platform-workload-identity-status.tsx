import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useRef, useState } from 'react'

import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ListStatus } from './list-panel'
import { PlatformChangeDrawer } from './platform-change-drawer'
import type {
  PlatformWorkloadIdentity,
  PlatformWorkloadIdentityStatusUpdate,
} from './platform-workload-identity-contracts'
import {
  workloadIdentityStatusLabels,
  workloadPrincipalTypeLabels,
} from './platform-workload-identity-labels'
import { WorkloadIdentityStatusForm } from './platform-workload-identity-status-form'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>
type ChangeStatus = PlatformWorkloadIdentityStatusUpdate['status']

function BindingFacts({ binding }: { binding: PlatformWorkloadIdentity }) {
  return (
    <dl className="grid gap-3 text-sm wrap-anywhere">
      <div>
        <dt>{m.keylo_workload_identities_binding_id()}</dt>
        <dd className="font-mono">{binding.id}</dd>
      </div>
      <div>
        <dt>{m.keylo_workload_identities_principal_id()}</dt>
        <dd className="font-mono">{binding.principal_id}</dd>
      </div>
      <div>
        <dt>{m.keylo_workload_identities_type()}</dt>
        <dd>{workloadPrincipalTypeLabels[binding.principal_type]()}</dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_domain()}</dt>
        <dd>{binding.trust_domain}</dd>
      </div>
      <div>
        <dt>{m.keylo_workload_identities_path()}</dt>
        <dd className="font-mono">{binding.workload_path}</dd>
      </div>
      <div>
        <dt>{m.keylo_workload_identities_status()}</dt>
        <dd>
          <ListStatus tone={binding.status === 'revoked' ? 'destructive' : 'neutral'}>
            {workloadIdentityStatusLabels[binding.status]()}
          </ListStatus>
        </dd>
      </div>
      <div>
        <dt>{m.keylo_certificates_validity()}</dt>
        <dd className="tabular-nums">
          {formatDateTime(binding.not_before, 'UTC')} – {formatDateTime(binding.not_after, 'UTC')}
        </dd>
      </div>
    </dl>
  )
}

function AuthorizedActions({
  binding,
  etag,
  writer,
  refresh,
  onSubmitTarget,
}: {
  binding: PlatformWorkloadIdentity
  etag: string
  writer: Writer
  refresh: () => Promise<void>
  onSubmitTarget: (id: string) => void
}) {
  const [status, setStatus] = useState<ChangeStatus>()
  const triggers = useRef<Partial<Record<ChangeStatus, HTMLButtonElement | null>>>({})
  const cancel = useRef<HTMLButtonElement>(null)
  function submit(input: PlatformWorkloadIdentityStatusUpdate) {
    if (writer.blocked || writer.feedback.busy) {
      return
    }
    setStatus(undefined)
    onSubmitTarget(binding.id)
    writer.submit(
      (operationId, proof) =>
        keyloClient.replacePlatformWorkloadIdentityStatus(
          binding.id,
          input,
          etag,
          operationId,
          proof,
        ),
      { onSuccess: () => undefined, onVerification: () => undefined, onConflict: refresh },
    )
  }
  if (status) {
    return (
      <WorkloadIdentityStatusForm
        binding={binding}
        status={status}
        cancelRef={cancel}
        busy={writer.blocked || writer.feedback.busy}
        onSubmit={submit}
        onCancel={() => {
          setStatus(undefined)
          requestAnimationFrame(() => triggers.current[status]?.focus())
        }}
      />
    )
  }
  return (
    <div className="flex flex-wrap gap-2">
      {(['disabled', 'revoked'] as const).map((value) => (
        <Button
          key={value}
          ref={(element) => {
            triggers.current[value] = element
          }}
          type="button"
          variant="destructive"
          disabled={writer.blocked || writer.feedback.busy}
          onClick={() => {
            writer.clear()
            setStatus(value)
            requestAnimationFrame(() => cancel.current?.focus())
          }}
        >
          {value === 'disabled'
            ? m.keylo_workload_identities_disable()
            : m.keylo_workload_identities_revoke()}
        </Button>
      ))}
    </div>
  )
}

function WorkloadIdentityActions(props: Parameters<typeof AuthorizedActions>[0]) {
  const session = useKeylo((state) => state.session)
  if (
    !session?.platform_permissions.includes('platform.workload_identities.read') ||
    !session.platform_permissions.includes('platform.workload_identities.write') ||
    props.binding.status !== 'active'
  ) {
    return null
  }
  return <AuthorizedActions {...props} />
}

export function PlatformWorkloadIdentityDrawer({
  id,
  writer,
  operationTarget,
  onClose,
  onRefreshList,
  onSubmitTarget,
}: {
  id?: string
  writer: Writer
  operationTarget?: string
  onClose: () => void
  onRefreshList: () => void
  onSubmitTarget: (id: string) => void
}) {
  return (
    <PlatformChangeDrawer
      id={id}
      resource="workload-identities"
      title={m.keylo_workload_identities_detail()}
      description={m.keylo_workload_identities_description()}
      unavailableText={m.keylo_workload_identities_unavailable()}
      read={(target, signal) => keyloClient.getPlatformWorkloadIdentity(target, signal)}
      writer={writer}
      operationTarget={operationTarget}
      onClose={onClose}
      onRefreshList={onRefreshList}
    >
      {(binding, etag, refresh) => (
        <>
          <BindingFacts binding={binding} />
          <WorkloadIdentityActions
            key={`${id}:${etag}`}
            binding={binding}
            etag={etag}
            writer={writer}
            refresh={refresh}
            onSubmitTarget={onSubmitTarget}
          />
        </>
      )}
    </PlatformChangeDrawer>
  )
}
