import { useState } from 'react'

import { type BusinessScope } from './business-access'
import { type useBusinessDetail, type useBusinessList } from './business-ui'
import { useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { useTransferAccess } from './transfer-ui'

export type FileDetail = Awaited<ReturnType<typeof keyloClient.getOrganizationFile>>
type FileRecord = FileDetail['data']

/** 删除只使用确认时的文件版本。回执恢复时保留其他文件的详情。 */
export function useFileDeletion({
  scope,
  org,
  id,
  setId,
  list,
  detail,
}: {
  scope: BusinessScope
  org: string
  id?: string
  setId: (id: string | undefined) => void
  list: ReturnType<typeof useBusinessList<FileRecord>>
  detail: ReturnType<typeof useBusinessDetail<FileDetail>>
}) {
  const access = useTransferAccess(scope)
  const [confirmation, setConfirmation] = useState<FileDetail>()
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const writer = useBusinessWrite(scope, 'file-delete', finish)

  function finish(deletedId: string) {
    const items = list.query.data?.items
    if (list.page > 1 && items?.length === 1 && items[0]?.id === deletedId) {
      list.setPage(list.page - 1)
    }
    if (id === deletedId) {
      setId(undefined)
      setConfirmation(undefined)
      setNeedsRefresh(false)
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
    if (!detail.data || needsRefresh || !access.can('organization.files.delete')) {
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
    if (!confirmation || !access.can('organization.files.delete')) {
      return
    }
    const { data, etag } = confirmation
    writer.submit(
      (operationId, proof) =>
        keyloClient.deleteOrganizationFile(org, data.id, etag, operationId, proof),
      {
        onSuccess: () => finish(data.id),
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
