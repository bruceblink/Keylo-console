import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { handleBusinessWriteError } from './business-write-errors'
import { KeyloError } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'

type Writer = ReturnType<typeof useBusinessWrite>

/** 平台变更详情按需读取。冲突时刷新详情和列表，复验期间关闭抽屉。 */
export function PlatformChangeDrawer<T>({
  id,
  resource,
  title,
  description,
  unavailableText,
  read,
  writer,
  operationTarget,
  onClose,
  onRefreshList,
  children,
}: {
  id?: string
  resource: string
  title: string
  description: string
  unavailableText: string
  read: (id: string, signal: AbortSignal) => Promise<{ data: T; etag: string }>
  writer: Writer
  operationTarget?: string
  onClose: () => void
  onRefreshList: () => void
  children: (data: T, etag: string, refresh: () => Promise<void>) => ReactNode
}) {
  const { handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: ['keylo', 'platform', resource, version, 'detail', id],
    queryFn: id
      ? async ({ signal }) => {
          try {
            return await read(id, signal)
          } catch (error) {
            if (!signal.aborted) {
              if (resource === 'certificate-renewal-recovery') {
                await handleBusinessWriteError(resource, error, handleError)
              } else {
                await handleError(error)
              }
            }
            throw error
          }
        }
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const unavailable = query.error instanceof KeyloError && query.error.status === 404
  const ineligible =
    resource === 'certificate-renewal-recovery' &&
    query.error instanceof KeyloError &&
    query.error.code === 'invalid_transition'
  async function refresh() {
    const result = await query.refetch()
    if (result.isSuccess) {
      onRefreshList()
    }
  }
  if (!id) {
    return null
  }
  return (
    <DetailDrawerShell
      open={!writer.verifying}
      title={title}
      description={description}
      onOpenChange={(open) => {
        if (!open && !writer.feedback.busy) {
          onClose()
        }
      }}
      footer={
        <Button
          variant="outline"
          disabled={query.isFetching || Boolean(seconds)}
          onClick={() => {
            if (unavailable || ineligible) {
              onRefreshList()
              onClose()
            } else {
              void refresh()
            }
          }}
        >
          <RefreshCw aria-hidden="true" />
          {unavailable || ineligible
            ? m.keylo_platform_accounts_refresh_list()
            : m.keylo_platform_accounts_refresh_detail()}
        </Button>
      }
    >
      <div className="grid gap-4">
        {(operationTarget === id || writer.blocked) && <BusinessWriteNotice writer={writer} />}
        {query.isPending ? (
          <p role="status">{m.keylo_loading()}</p>
        ) : ineligible ? (
          <p role="status">{m.keylo_renewal_recovery_unavailable()}</p>
        ) : unavailable ? (
          <p role="status">{unavailableText}</p>
        ) : query.isError ? (
          <ErrorNotice error={query.error} seconds={seconds} />
        ) : (
          children(query.data.data, query.data.etag, refresh)
        )}
      </div>
    </DetailDrawerShell>
  )
}
