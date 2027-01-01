import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { useEffect, useState } from 'react'

import { BusinessWriteNotice, type useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { type InboxMessage } from './inbox-contracts'
import { inboxDate, inboxScopeLabel } from './inbox-list'
import { useOrgAccess } from './org-access'

function isInboxUnavailable(error: unknown) {
  return error instanceof KeyloError && error.status === 404
}

function InboxMessageContent({
  current,
  stale,
  rechecked,
  disabled,
  refreshDisabled,
  writer,
  onRecheck,
  onChangeState,
  onRefresh,
}: {
  current: InboxMessage & { body: string }
  stale: boolean
  rechecked: boolean
  disabled: boolean
  refreshDisabled: boolean
  writer: ReturnType<typeof useBusinessWrite>
  onRecheck: () => void
  onChangeState: (read: boolean, starred: boolean) => void
  onRefresh: () => void
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <h2 className="text-lg font-semibold wrap-anywhere">{current.title}</h2>
      <dl className="content-indent text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <div>
          <dt className="sr-only">{m.keylo_inbox_scope()}</dt>
          <dd>{inboxScopeLabel(current.scope)}</dd>
        </div>
        <div>
          <dt className="sr-only">{m.keylo_inbox_published()}</dt>
          <dd>{inboxDate(current.published_at)}</dd>
        </div>
        <div>
          <dt className="sr-only">{m.keylo_inbox_status()}</dt>
          <dd>{current.read_at ? m.keylo_inbox_read() : m.keylo_inbox_unread()}</dd>
        </div>
      </dl>
      <p className="border-border border-t pt-4 text-sm wrap-anywhere whitespace-pre-wrap">
        {current.body}
      </p>
      {stale && (
        <p role="alert" className="text-sm">
          {m.keylo_inbox_conflict()}
        </p>
      )}
      {rechecked && (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_inbox_refreshed()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {stale ? (
          <Button type="button" onClick={onRecheck}>
            {m.keylo_inbox_recheck()}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => onChangeState(!current.read_at, current.starred)}
            >
              {current.read_at ? m.keylo_inbox_mark_unread() : m.keylo_inbox_mark_read()}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => onChangeState(Boolean(current.read_at), !current.starred)}
            >
              <Star aria-hidden="true" className={current.starred ? 'fill-current' : undefined} />
              {current.starred ? m.keylo_inbox_unstar() : m.keylo_inbox_star()}
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" disabled={refreshDisabled} onClick={onRefresh}>
          {m.keylo_inbox_refresh_detail()}
        </Button>
      </div>
      <BusinessWriteNotice writer={writer} />
    </div>
  )
}

/** 详情读取不改变状态。冲突后必须重新核对，才允许再次提交。 */
export function InboxDetailDrawer({
  id,
  queryPrefix,
  writer,
  onClose,
  onUnavailable,
}: {
  id: string
  queryPrefix: readonly unknown[]
  writer: ReturnType<typeof useBusinessWrite>
  onClose: () => void
  onUnavailable: () => void
}) {
  const { handleError } = useOrgAccess()
  const [stale, setStale] = useState(false)
  const [rechecked, setRechecked] = useState(false)
  const query = useQuery({
    queryKey: [...queryPrefix, 'detail', id],
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.getInboxMessage(id, signal)
      } catch (error) {
        if (!signal.aborted && !isInboxUnavailable(error)) {
          await handleError(error)
        }
        throw error
      }
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: (current) => !current.state.error,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  useEffect(() => {
    if (isInboxUnavailable(query.error)) {
      onUnavailable()
    }
  }, [query.error, onUnavailable])

  async function recheck() {
    const result = await query.refetch()
    if (!result.isError && result.data) {
      setStale(false)
      setRechecked(true)
      writer.clear()
    }
  }
  function changeState(read: boolean, starred: boolean) {
    if (!query.data || query.isError || query.isFetching || stale || writer.blocked) {
      return
    }
    const etag = query.data.etag
    setRechecked(false)
    writer.submit(
      async (operation) => {
        try {
          return await keyloClient.replaceInboxMessageState(id, { read, starred }, etag, operation)
        } catch (error) {
          if (isInboxUnavailable(error)) {
            onUnavailable()
          }
          throw error
        }
      },
      {
        onSuccess: () => {},
        onConflict: async () => {
          setStale(true)
        },
        onVerification: () => {},
      },
    )
  }
  const current = !query.isError && !query.isFetching ? query.data?.data : undefined
  const disabled = writer.blocked || writer.feedback.busy || stale || query.isFetching
  return (
    <DetailDrawerShell
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
      title={m.keylo_inbox_detail()}
      isLoading={query.isPending || query.isFetching}
    >
      {query.isError && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {current && (
        <InboxMessageContent
          current={current}
          stale={stale}
          rechecked={rechecked}
          disabled={disabled}
          refreshDisabled={writer.feedback.busy || Boolean(seconds)}
          writer={writer}
          onRecheck={() => void recheck()}
          onChangeState={changeState}
          onRefresh={() => void query.refetch()}
        />
      )}
    </DetailDrawerShell>
  )
}
