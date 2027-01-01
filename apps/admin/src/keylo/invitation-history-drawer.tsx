import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Inbox, RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import {
  canReinvite,
  invitationHistoryParamsSchema,
  invitationHistoryStatusSchema,
  type InvitationHistoryItem,
  type InvitationHistoryStatus,
} from './invitation-history-contracts'
import { ListEmptyState, ListStatus } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import { useKeylo } from './store'

const statusLabels: Record<InvitationHistoryStatus, () => string> = {
  pending: m.keylo_invitation_history_pending,
  sent: m.keylo_invitation_history_sent,
  accepted: m.keylo_invitation_history_accepted,
  invalidated: m.keylo_invitation_history_invalidated,
  expired: m.keylo_invitation_history_expired,
  failed: m.keylo_invitation_history_failed,
}

function HistoryFilters({
  onApply,
}: {
  onApply: (q?: string, status?: InvitationHistoryStatus) => void
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<InvitationHistoryStatus>()
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        const parsed = invitationHistoryParamsSchema.safeParse({ q: search || undefined, status })
        setInvalid(!parsed.success)
        if (parsed.success) {
          onApply(parsed.data.q, parsed.data.status)
        }
      }}
    >
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="invitation-history-search" className="text-sm font-medium">
          {m.keylo_invitation_history_search()}
        </label>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            id="invitation-history-search"
            className="h-9 flex-1 pointer-coarse:h-11"
            value={search}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'invitation-history-search-error' : undefined}
            onChange={(event) => {
              setSearch(event.target.value)
              setInvalid(false)
            }}
          />
          <Button type="submit" variant="outline" className="h-9 pointer-coarse:h-11">
            {m.keylo_invitation_history_query()}
          </Button>
        </div>
        {invalid && (
          <p id="invitation-history-search-error" role="alert" className="text-destructive text-sm">
            {m.keylo_invitation_history_invalid()}
          </p>
        )}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="invitation-history-status" className="text-sm font-medium">
          {m.keylo_invitation_history_status()}
        </label>
        <select
          id="invitation-history-status"
          className="border-input bg-background h-9 min-w-0 rounded-md border px-3 text-sm pointer-coarse:h-11"
          value={status ?? ''}
          onChange={(event) => {
            setStatus(
              invitationHistoryStatusSchema.optional().parse(event.target.value || undefined),
            )
          }}
        >
          <option value="">{m.keylo_invitation_history_all()}</option>
          {invitationHistoryStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]()}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          onClick={() => {
            setSearch('')
            setStatus(undefined)
            setInvalid(false)
            onApply()
          }}
        >
          {m.keylo_invitation_history_reset()}
        </Button>
      </div>
    </form>
  )
}

function HistoryRecord({
  item,
  locked,
  onReinvite,
}: {
  item: InvitationHistoryItem
  locked: boolean
  onReinvite: (recipient: string) => void
}) {
  return (
    <li className="border-border grid min-w-0 gap-2 rounded-lg border p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 text-sm font-medium wrap-anywhere">{item.recipient}</span>
        <ListStatus
          tone={item.status === 'sent' || item.status === 'accepted' ? 'success' : 'neutral'}
        >
          {statusLabels[item.status]()}
        </ListStatus>
      </div>
      <dl className="text-muted-foreground grid gap-1 text-xs">
        <div>
          <dt className="inline">{m.keylo_invitation_history_created()} · </dt>
          <dd className="inline tabular-nums">{formatDateTime(item.created_at)}</dd>
        </div>
        <div>
          <dt className="inline">{m.keylo_invitation_history_expires()} · </dt>
          <dd className="inline tabular-nums">{formatDateTime(item.expires_at)}</dd>
        </div>
      </dl>
      {canReinvite(item.status) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          disabled={locked}
          onClick={() => onReinvite(item.recipient)}
        >
          {m.keylo_invitation_history_reinvite()}
        </Button>
      )}
    </li>
  )
}

function HistoryResults({
  query,
  seconds,
  locked,
  onPage,
  onReinvite,
}: {
  query: UseQueryResult<Awaited<ReturnType<typeof keyloClient.listOrganizationInvitations>>>
  seconds: number
  locked: boolean
  onPage: (page: number) => void
  onReinvite: (recipient: string) => void
}) {
  if (query.isPending) {
    return <PageLoading compact />
  }
  if (query.isError) {
    return (
      <div className="grid justify-items-start gap-2">
        <ErrorNotice error={query.error} seconds={seconds} />
        <Button
          variant="outline"
          className="h-9 pointer-coarse:h-11"
          disabled={Boolean(seconds)}
          onClick={() => void query.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  return (
    <>
      {query.data.items.length ? (
        <ul className="grid min-w-0 gap-2">
          {query.data.items.map((item) => (
            <HistoryRecord key={item.id} item={item} locked={locked} onReinvite={onReinvite} />
          ))}
        </ul>
      ) : (
        <div role="status" className="[&>div]:min-h-24 [&>div]:py-3">
          <ListEmptyState icon={<Inbox />}>{m.keylo_invitation_history_empty()}</ListEmptyState>
        </div>
      )}
      <Pagination
        pagination={query.data.pagination}
        onPageChange={onPage}
        disabled={query.isFetching}
      />
    </>
  )
}

/** 抽屉只在当前成员主动打开并具备邀请权限时读取本人记录。 */
export function InvitationHistoryDrawer({
  organizationId,
  onClose,
  onReinvite,
  locked,
}: {
  organizationId: string
  onClose: () => void
  onReinvite: (recipient: string) => void
  locked: boolean
}) {
  const { can, handleError } = useOrgAccess()
  const { session, scopeVersion } = useKeylo()
  const allowed =
    can('organization.members.read') &&
    can('organization.invitations.create') &&
    session?.active_organization_id === organizationId
  const [page, setPage] = useState(1)
  const [q, setQ] = useState<string>()
  const [status, setStatus] = useState<InvitationHistoryStatus>()
  const query = useQuery({
    queryKey: [
      ...organizationKey(organizationId),
      'my-invitations',
      session?.user.id,
      scopeVersion,
      q,
      status,
      page,
    ],
    queryFn: allowed
      ? ({ signal }) =>
          readOrganization(
            () =>
              keyloClient.listOrganizationInvitations(
                organizationId,
                { page, page_size: 20, q, status },
                signal,
              ),
            handleError,
          )
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  if (!allowed) {
    return null
  }
  return (
    <DetailDrawerShell
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.keylo_invitation_history_title()}
      description={m.keylo_invitation_history_description()}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            disabled={query.isFetching || Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {m.keylo_invitation_history_back()}
          </Button>
        </div>
      }
    >
      <div className="@container grid min-w-0 gap-5">
        <HistoryFilters
          onApply={(nextQ, nextStatus) => {
            setQ(nextQ)
            setStatus(nextStatus)
            setPage(1)
          }}
        />
        <HistoryResults
          query={query}
          seconds={seconds}
          locked={locked}
          onPage={setPage}
          onReinvite={onReinvite}
        />
      </div>
    </DetailDrawerShell>
  )
}
