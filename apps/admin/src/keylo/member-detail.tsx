import { DetailDrawerShell } from '@/components/shells/detail-drawer-shell'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { skipToken, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'

import { KeyloError, keyloClient } from './client'
import type { Member } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { ListStatus } from './list-panel'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'

function MemberFacts({ member }: { member: Member }) {
  return (
    <div className="@container min-w-0">
      <dl className="grid min-w-0 gap-4 text-sm @sm:grid-cols-[minmax(0,1fr)_minmax(6rem,auto)] @sm:items-start">
        <div className="grid min-w-0 gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_member_username()}</dt>
          <dd className="font-medium wrap-anywhere">{member.name}</dd>
        </div>
        <div className="grid gap-1.5">
          <dt className="text-muted-foreground">{m.keylo_member_status()}</dt>
          <dd>
            <ListStatus tone={member.status === 'active' ? 'success' : 'neutral'}>
              {member.status === 'active' ? m.keylo_member_active() : m.keylo_member_disabled()}
            </ListStatus>
          </dd>
        </div>
        <div className="grid min-w-0 gap-1.5 @sm:col-span-2">
          <dt className="text-muted-foreground">{m.keylo_member_id()}</dt>
          <dd className="font-mono text-xs wrap-anywhere tabular-nums">{member.id}</dd>
        </div>
        <div className="grid min-w-0 gap-1.5 @sm:col-span-2">
          <dt className="text-muted-foreground">{m.keylo_member_user_id()}</dt>
          <dd className="font-mono text-xs wrap-anywhere tabular-nums">{member.user_id}</dd>
        </div>
      </dl>
    </div>
  )
}

/** 仅在抽屉打开时读取当前组织的成员信息，关闭后释放查询数据。 */
export function MemberDetailDrawer({
  organizationId,
  memberId,
  onClose,
  onRefreshList,
}: {
  organizationId: string
  memberId?: string
  onClose: () => void
  onRefreshList: () => void
}) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const allowed = can('organization.members.read')
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'member-detail', memberId, version],
    queryFn: memberId
      ? ({ signal }) =>
          readOrganization(
            () => keyloClient.getOrganizationMember(organizationId, memberId, signal),
            handleError,
          )
      : skipToken,
    enabled: allowed && Boolean(memberId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  const unavailable = query.error instanceof KeyloError && query.error.status === 404

  async function refreshDetail() {
    const result = await query.refetch()
    if (result.isSuccess) {
      onRefreshList()
    }
  }

  if (!memberId || !allowed) {
    return null
  }

  return (
    <DetailDrawerShell
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
      title={m.keylo_member_detail_title()}
      description={m.keylo_member_detail_description()}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {unavailable ? (
            <Button
              variant="outline"
              onClick={() => {
                onRefreshList()
                onClose()
              }}
            >
              <RefreshCw aria-hidden="true" />
              {m.keylo_member_refresh_list()}
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={query.isFetching || Boolean(seconds)}
              onClick={() => void refreshDetail()}
            >
              <RefreshCw aria-hidden="true" />
              {m.keylo_member_refresh_detail()}
            </Button>
          )}
        </div>
      }
    >
      {query.isPending ? (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_loading()}
        </p>
      ) : unavailable ? (
        <p role="status" className="text-muted-foreground text-sm">
          {m.keylo_member_detail_unavailable()}
        </p>
      ) : query.isError ? (
        <ErrorNotice error={query.error} seconds={seconds} />
      ) : (
        <MemberFacts member={query.data} />
      )}
    </DetailDrawerShell>
  )
}
