import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { type Dictionary } from './business-contracts'
import { type useBusinessDetail, type useBusinessList } from './business-ui'
import { useBusinessWrite } from './business-write'
import { keyloClient } from './client'

type DictionaryDetail = { data: Dictionary; etag: string }

/** 删除使用确认时的版本。恢复回执时只关闭被删除的字典。 */
export function useDictionaryDeletion({
  scope,
  code,
  setCode,
  close,
  list,
  detail,
  canDelete,
}: {
  scope: BusinessScope
  code?: string
  setCode: (code: string | undefined) => void
  close: () => void
  list: ReturnType<typeof useBusinessList<Dictionary>>
  detail: ReturnType<typeof useBusinessDetail<DictionaryDetail>>
  canDelete: boolean
}) {
  const [confirmation, setConfirmation] = useState<DictionaryDetail>()
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const writer = useBusinessWrite(scope, 'dictionary-delete', finish)

  function finish(deletedCode: string) {
    const items = list.query.data?.items
    if (list.page > 1 && items?.length === 1 && items[0]?.code === deletedCode) {
      list.setPage(list.page - 1)
    }
    if (code === deletedCode) {
      setConfirmation(undefined)
      setNeedsRefresh(false)
      setCode(undefined)
      close()
    }
  }

  function reset() {
    setConfirmation(undefined)
    setNeedsRefresh(false)
    writer.clear()
  }

  async function refresh() {
    setNeedsRefresh(true)
    const result = await detail.refetch()
    if (result.isSuccess) {
      setNeedsRefresh(false)
    }
  }

  function request() {
    if (!canDelete || !detail.data || detail.data.data.enabled || needsRefresh) {
      return
    }
    writer.clear()
    setConfirmation(detail.data)
  }

  function cancel() {
    setConfirmation(undefined)
    writer.clear()
  }

  function confirm() {
    if (!canDelete || !confirmation || confirmation.data.enabled) {
      return
    }
    const { data, etag } = confirmation
    writer.submit(
      (operationId, proof) =>
        scope.type === 'platform'
          ? keyloClient.deletePlatformDictionary(data.code, etag, operationId, proof)
          : keyloClient.deleteOrganizationDictionary(
              scope.organizationId,
              data.code,
              etag,
              operationId,
              proof,
            ),
      {
        onSuccess: () => finish(data.code),
        onVerification: () => undefined,
        onConflict: async () => {
          setConfirmation(undefined)
          await refresh()
        },
      },
    )
  }

  return { writer, confirmation, needsRefresh, reset, refresh, request, cancel, confirm }
}

export function DictionaryDeleteActions({
  deletion,
  enabled,
  canDelete,
  fetching,
}: {
  deletion: ReturnType<typeof useDictionaryDeletion>
  enabled: boolean
  canDelete: boolean
  fetching: boolean
}) {
  const { writer, confirmation, needsRefresh } = deletion
  if (!canDelete) {
    return null
  }
  return (
    <div className="grid gap-2">
      {confirmation ? (
        <>
          <p>{m.keylo_dictionary_delete_confirm()}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={writer.feedback.busy || writer.blocked}
              onClick={deletion.confirm}
            >
              {m.keylo_transfer_confirm_delete()}
            </Button>
            <Button variant="outline" disabled={writer.feedback.busy} onClick={deletion.cancel}>
              {m.keylo_cancel()}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Button
            variant="destructive"
            disabled={enabled || fetching || needsRefresh || writer.blocked}
            onClick={deletion.request}
          >
            {m.keylo_dictionary_delete()}
          </Button>
          {enabled && (
            <p className="text-muted-foreground text-sm">{m.keylo_dictionary_delete_disabled()}</p>
          )}
          {needsRefresh && (
            <Button variant="outline" disabled={fetching} onClick={() => void deletion.refresh()}>
              {m.keylo_transfer_refresh()}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
