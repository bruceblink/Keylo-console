import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { ClipboardList, Eye, RefreshCw, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { Member, MemberPage } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { InvitationHistoryDrawer } from './invitation-history-drawer'
import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { MemberDetailDrawer } from './member-detail'
import { MemberInviteDialog } from './member-invite-dialog'
import { MemberOperationNotice, useMemberNotice, type RoleResume } from './member-operation'
import { MemberRolesDialog } from './member-roles-dialog'
import { useLocation } from './navigation'
import { Can, useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { PageLoading } from './page-loading'
import {
  RoleMemberFilterNotice,
  useMemberListQuery,
  useRoleMemberFilter,
} from './role-members-filter'
import { useKeylo } from './store'
import { usePageTitle } from './title'

function MemberListHeader({
  refreshing,
  locked,
  showInvite,
  showHistory,
  onRefresh,
  onInvite,
  onHistory,
}: {
  refreshing: boolean
  locked: boolean
  showInvite: boolean
  showHistory: boolean
  onRefresh: () => void
  onInvite: (button: HTMLButtonElement) => void
  onHistory: (button: HTMLButtonElement) => void
}) {
  return (
    <ListPanelToolbar>
      <PageHeader
        compact
        title={m.keylo_members_page()}
        description={
          showInvite ? m.keylo_members_description() : m.keylo_role_members_description()
        }
        actions={
          <>
            <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
              <RefreshCw aria-hidden="true" />
              {m.keylo_data_refresh()}
            </Button>
            {showInvite && (
              <Can permission="organization.invitations.create">
                {showHistory && (
                  <Button variant="outline" onClick={(event) => onHistory(event.currentTarget)}>
                    <ClipboardList aria-hidden="true" />
                    {m.keylo_invitation_history_title()}
                  </Button>
                )}
                <Button disabled={locked} onClick={(event) => onInvite(event.currentTarget)}>
                  <UserPlus aria-hidden="true" />
                  {m.keylo_invite_title()}
                </Button>
              </Can>
            )}
          </>
        }
      />
    </ListPanelToolbar>
  )
}

function MemberList({
  members,
  canManage,
  onOpen,
  onDetail,
}: {
  members: Member[]
  canManage: boolean
  onOpen: (member: Member, trigger: HTMLButtonElement) => void
  onDetail: (member: Member, trigger: HTMLButtonElement) => void
}) {
  const { can } = useOrgAccess()
  const canReadRoles = can('organization.members.roles.read')
  return (
    <ListTable label={m.keylo_members_page()}>
      <ListHeader>
        <ListRow>
          <ListHead
            className={
              canReadRoles ? 'min-w-24 @sm/list-panel:w-3/5' : 'min-w-24 @sm/list-panel:w-4/5'
            }
          >
            {m.keylo_member_name()}
          </ListHead>
          <ListHead className="@sm/list-panel:w-1/5">{m.keylo_member_status()}</ListHead>
          {canReadRoles && (
            <ListHead className="text-end @sm/list-panel:w-1/5">
              {m.keylo_member_actions()}
            </ListHead>
          )}
        </ListRow>
      </ListHeader>
      <ListBody>
        {members.map((member) => (
          <ListRow key={member.id}>
            <ListCell className="min-w-24 font-medium wrap-anywhere whitespace-normal">
              <Button
                type="button"
                variant="ghost"
                className="text-primary h-auto max-w-full justify-start px-0 text-start wrap-anywhere whitespace-normal hover:underline"
                aria-label={m.keylo_member_view_detail({ name: member.name })}
                onClick={(event) => onDetail(member, event.currentTarget)}
              >
                <span className="min-w-0 wrap-anywhere">{member.name}</span>
                <Eye aria-hidden="true" className="size-3.5 shrink-0" />
              </Button>
            </ListCell>
            <ListCell>
              <ListStatus tone={member.status === 'active' ? 'success' : 'neutral'}>
                {member.status === 'active' ? m.keylo_member_active() : m.keylo_member_disabled()}
              </ListStatus>
            </ListCell>
            {canReadRoles && (
              <ListCell className="text-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(event) => onOpen(member, event.currentTarget)}
                >
                  {canManage ? m.keylo_member_manage_roles() : m.keylo_member_view_roles()}
                </Button>
              </ListCell>
            )}
          </ListRow>
        ))}
      </ListBody>
    </ListTable>
  )
}

function MemberResults({
  data,
  error,
  pending,
  fetching,
  seconds,
  canManage,
  onRefresh,
  onPage,
  onFirstPage,
  roleFiltered,
  onOpen,
  onDetail,
}: {
  data?: MemberPage
  error: unknown
  pending: boolean
  fetching: boolean
  seconds: number
  canManage: boolean
  onRefresh: () => void
  onPage: (page: number) => void
  onFirstPage: () => void
  roleFiltered: boolean
  onOpen: (member: Member, trigger: HTMLButtonElement) => void
  onDetail: (member: Member, trigger: HTMLButtonElement) => void
}) {
  return (
    <>
      {pending && <PageLoading />}
      {Boolean(error) && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={error} seconds={seconds} />
          <Button variant="outline" disabled={Boolean(seconds)} onClick={onRefresh}>
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {data && (
        <>
          {data.items.length ? (
            <MemberList
              members={data.items}
              canManage={canManage}
              onOpen={onOpen}
              onDetail={onDetail}
            />
          ) : (
            <div className="grid justify-items-center gap-3 py-16">
              <p className="text-muted-foreground text-center text-sm">
                {roleFiltered ? m.keylo_role_members_empty() : m.keylo_member_empty()}
              </p>
              {data.pagination.page > 1 && (
                <Button variant="outline" onClick={onFirstPage}>
                  {m.keylo_role_first_page()}
                </Button>
              )}
            </div>
          )}
          <ListPanelFooter>
            <Pagination
              pagination={data.pagination}
              onPageChange={onPage}
              disabled={fetching || Boolean(seconds)}
            />
          </ListPanelFooter>
        </>
      )}
    </>
  )
}

function MemberDialogs({
  organizationId,
  organizationName,
  invite,
  recipient,
  history,
  detailId,
  locked,
  member,
  allowEdit,
  resume,
  onClose,
  onInviteClose,
  onReinvite,
  onDetailRefresh,
  publish,
}: {
  organizationId: string
  organizationName: string
  invite: boolean
  recipient?: string
  history: boolean
  detailId?: string
  locked: boolean
  member?: Member
  allowEdit: boolean
  resume?: { draft: RoleResume; error: unknown }
  onClose: () => void
  onInviteClose: () => void
  onReinvite: (recipient: string) => void
  onDetailRefresh: () => void
  publish: ReturnType<typeof useMemberNotice>['publish']
}) {
  return (
    <>
      {invite && (
        <MemberInviteDialog
          organizationId={organizationId}
          organizationName={organizationName}
          initialRecipient={recipient}
          onClose={onInviteClose}
          publish={publish}
        />
      )}
      {member && (
        <MemberRolesDialog
          organizationId={organizationId}
          member={member}
          allowEdit={allowEdit}
          resume={resume}
          onClose={onClose}
          publish={publish}
        />
      )}
      {history && (
        <InvitationHistoryDrawer
          organizationId={organizationId}
          locked={locked}
          onClose={onClose}
          onReinvite={onReinvite}
        />
      )}
      <MemberDetailDrawer
        organizationId={organizationId}
        memberId={detailId}
        onClose={onClose}
        onRefreshList={onDetailRefresh}
      />
    </>
  )
}

function useMemberFocus(filtered: boolean, data: MemberPage | undefined, dialogOpen: boolean) {
  const trigger = useRef<HTMLButtonElement | null>(null)
  const filterNotice = useRef<HTMLDivElement | null>(null)
  const pendingReturn = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const button = pendingReturn.current
    if (!button || dialogOpen) {
      return
    }
    if (!button.isConnected) {
      pendingReturn.current = null
      if (document.activeElement === document.body) {
        filterNotice.current?.querySelector('a')?.focus()
      }
    }
  }, [data, dialogOpen])

  function restore() {
    const button = trigger.current
    pendingReturn.current = filtered ? button : null
    requestAnimationFrame(() => {
      if (button?.isConnected) {
        button.focus()
      } else if (filtered) {
        pendingReturn.current = null
        filterNotice.current?.querySelector('a')?.focus()
      }
    })
  }

  return { trigger, filterNotice, restore }
}

function MemberNotices({
  noticeState,
  canManage,
  onResume,
}: {
  noticeState: ReturnType<typeof useMemberNotice>
  canManage: boolean
  onResume: (draft: RoleResume, error: unknown, button: HTMLButtonElement) => void
}) {
  const { notice, publish, acknowledged, acknowledge } = noticeState
  return notice ? (
    <div className="p-4">
      <MemberOperationNotice
        key={notice.operationId}
        notice={notice}
        publish={publish}
        acknowledged={acknowledged}
        acknowledge={acknowledge}
        canResume={canManage}
        onResume={onResume}
      />
    </div>
  ) : null
}

function MembersHeader({
  refreshing,
  locked,
  showInvite,
  showHistory,
  onRefresh,
  trigger,
  setInvite,
  setHistory,
}: {
  refreshing: boolean
  locked: boolean
  showInvite: boolean
  showHistory: boolean
  onRefresh: () => void
  trigger: { current: HTMLButtonElement | null }
  setInvite: (value: boolean) => void
  setHistory: (value: boolean) => void
}) {
  return (
    <MemberListHeader
      refreshing={refreshing}
      locked={locked}
      showInvite={showInvite}
      showHistory={showHistory}
      onRefresh={onRefresh}
      onInvite={(button) => {
        trigger.current = button
        setInvite(true)
      }}
      onHistory={(button) => {
        trigger.current = button
        setHistory(true)
      }}
    />
  )
}

function MembersContent({ organizationId, search }: { organizationId: string; search: string }) {
  const [page, setPage] = useState(1)
  const [invite, setInvite] = useState(false)
  const [history, setHistory] = useState(false)
  const [recipient, setRecipient] = useState<string>()
  const [member, setMember] = useState<Member>()
  const [detailId, setDetailId] = useState<string>()
  const [resume, setResume] = useState<{ draft: RoleResume; error: unknown }>()
  const { can } = useOrgAccess()
  const filter = useRoleMemberFilter(organizationId, search)
  const session = useKeylo((state) => state.session)
  const organizationName =
    session?.organizations.find((org) => org.id === organizationId)?.name ?? organizationId
  const canViewInvitations =
    can('organization.members.read') &&
    can('organization.invitations.create') &&
    session?.active_organization_id === organizationId
  const noticeState = useMemberNotice(organizationId)
  const { notice, publish, acknowledged } = noticeState
  const locked = notice?.status === 'unknown' && !acknowledged
  const canManage =
    can('organization.members.roles.write') && can('organization.roles.read') && !locked
  const query = useMemberListQuery(organizationId, page, filter)
  const { trigger, filterNotice, restore } = useMemberFocus(
    Boolean(filter.role),
    query.data,
    Boolean(member || detailId || invite || history),
  )
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  function close() {
    setInvite(false)
    setHistory(false)
    setRecipient(undefined)
    setMember(undefined)
    setDetailId(undefined)
    setResume(undefined)
    restore()
  }
  // 重新邀请结束后重新打开记录，读取服务端最新结果。
  function closeInvite() {
    if (recipient && canViewInvitations) {
      setInvite(false)
      setRecipient(undefined)
      setHistory(true)
    } else {
      close()
    }
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ListPanel fill>
        <MembersHeader
          refreshing={!filter.ready || query.isFetching || Boolean(seconds)}
          locked={locked}
          showInvite={filter.role === undefined}
          showHistory={canViewInvitations}
          onRefresh={() => void query.refetch()}
          trigger={trigger}
          setInvite={setInvite}
          setHistory={setHistory}
        />
        <MemberNotices
          noticeState={noticeState}
          canManage={canManage}
          onResume={(draft, error, button) => {
            trigger.current = button
            setResume({ draft, error })
            setMember(draft.member)
          }}
        />
        <div ref={filterNotice}>
          <RoleMemberFilterNotice filter={filter} />
        </div>
        {filter.ready && (
          <MemberResults
            data={query.data}
            error={query.error}
            pending={query.isPending}
            fetching={query.isFetching}
            seconds={seconds}
            canManage={canManage}
            onRefresh={() => void query.refetch()}
            onPage={setPage}
            onFirstPage={() => setPage(1)}
            roleFiltered={Boolean(filter.role)}
            onOpen={(item, button) => {
              trigger.current = button
              setMember(item)
            }}
            onDetail={(item, button) => {
              trigger.current = button
              setDetailId(item.id)
            }}
          />
        )}
      </ListPanel>
      <MemberDialogs
        organizationId={organizationId}
        organizationName={organizationName}
        invite={invite && can('organization.invitations.create')}
        recipient={recipient}
        history={history && canViewInvitations}
        detailId={detailId}
        locked={locked}
        member={member && can('organization.members.roles.read') ? member : undefined}
        allowEdit={canManage}
        resume={resume}
        onClose={close}
        onInviteClose={closeInvite}
        onReinvite={(email) => {
          setHistory(false)
          setRecipient(email)
          setInvite(true)
        }}
        onDetailRefresh={() => void query.refetch()}
        publish={publish}
      />
    </div>
  )
}

export function MembersPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_members_page())
  const version = useKeylo((state) => state.scopeVersion)
  const location = useLocation()
  const search = location.includes('?') ? location.slice(location.indexOf('?')) : ''
  return (
    <MembersContent
      key={`${organizationId}:${version}:${search}`}
      organizationId={organizationId}
      search={search}
    />
  )
}
