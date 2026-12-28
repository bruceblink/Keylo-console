import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { type useBusinessDetail } from './business-ui'
import { useBusinessWrite } from './business-write'
import { keyloClient } from './client'

type VersionedJob = Awaited<ReturnType<typeof keyloClient.getOrganizationJob>>

/** 删除只清除导出正文。版本变化后重新读取并要求再次确认。 */
export function useJobResultDeletion(
  scope: BusinessScope,
  org: string,
  detail: ReturnType<typeof useBusinessDetail<VersionedJob>>,
  allowed: boolean,
) {
  const [confirmation, setConfirmation] = useState<VersionedJob>()
  const writer = useBusinessWrite(scope, 'job-result-delete')
  const current = detail.data
  const eligible = (value?: VersionedJob) =>
    value?.data.kind === 'dictionary_csv_export' &&
    value.data.status === 'succeeded' &&
    !value.data.result_deleted_at

  function reset() {
    setConfirmation(undefined)
    writer.clear()
  }
  function request() {
    if (allowed && current && eligible(current)) {
      writer.clear()
      setConfirmation(current)
    }
  }
  function confirm() {
    if (!allowed || !confirmation || !eligible(confirmation)) {
      return
    }
    const { data, etag } = confirmation
    writer.submit(
      (operationId, proof) =>
        keyloClient.deleteOrganizationJobResult(org, data.id, etag, operationId, proof),
      {
        onSuccess: () => {
          setConfirmation(undefined)
          void detail.refetch()
        },
        onVerification: () => setConfirmation(undefined),
        onConflict: async () => {
          setConfirmation(undefined)
          await detail.refetch()
        },
      },
    )
  }
  return {
    writer,
    confirmation,
    isEligible: eligible(current) && !detail.isFetching,
    request,
    reset,
    confirm,
  }
}

export function JobResultDeleteAction({
  deletion,
  allowed,
  deletedAt,
}: {
  deletion: ReturnType<typeof useJobResultDeletion>
  allowed: boolean
  deletedAt?: string
}) {
  const { writer, confirmation } = deletion
  if (deletedAt) {
    return (
      <p role="status">
        {m.keylo_job_result_deleted()} · {formatDateTime(deletedAt)}
      </p>
    )
  }
  if (!allowed || !deletion.isEligible) {
    return null
  }
  return confirmation ? (
    <div className="grid gap-2">
      <p>{m.keylo_job_result_delete_confirm()}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          disabled={writer.feedback.busy || writer.blocked}
          onClick={deletion.confirm}
        >
          {m.keylo_transfer_confirm_delete()}
        </Button>
        <Button variant="outline" disabled={writer.feedback.busy} onClick={deletion.reset}>
          {m.keylo_cancel()}
        </Button>
      </div>
    </div>
  ) : (
    <Button variant="destructive" disabled={writer.blocked} onClick={deletion.request}>
      {m.keylo_job_result_delete()}
    </Button>
  )
}
