import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { AnnouncementContents } from './announcements'
import {
  announcementApprovalLabel,
  approvalActions,
  validDecision,
  type ApprovalAction,
  type ApprovalView,
} from './approval-logic'
import { type BusinessScope } from './business-access'
import {
  BusinessDetailButton,
  BusinessDialog,
  BusinessPage,
  BusinessRefreshButton,
  BusinessTable,
  useBusinessDetail,
} from './business-ui'
import { businessKey, BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { InboxRelatedLinks } from './inbox-related-links'
import { ListStatus } from './list-panel'
import { useOrgAccess } from './org-access'
import type { OrganizationApprovalDetail } from './phase05-contracts'
import { useKeylo } from './store'

function statusLabel(status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'expired') {
  switch (status) {
    case 'pending':
      return m.keylo_approval_pending()
    case 'approved':
      return m.keylo_approval_approved()
    case 'rejected':
      return m.keylo_approval_rejected()
    case 'withdrawn':
      return m.keylo_approval_withdrawn()
    case 'expired':
      return m.keylo_approval_expired()
  }
}

function executionLabel(status: 'not_started' | 'succeeded' | 'failed') {
  switch (status) {
    case 'not_started':
      return m.keylo_approval_not_started()
    case 'succeeded':
      return m.keylo_approval_succeeded()
    case 'failed':
      return m.keylo_approval_failed()
  }
}

function actionLabel(action: ApprovalAction, kind: OrganizationApprovalDetail['kind']) {
  switch (action) {
    case 'approve':
      return m.keylo_approval_approve()
    case 'reject':
      return m.keylo_approval_reject()
    case 'withdraw':
      return m.keylo_approval_withdraw()
    case 'execute':
      return kind === 'announcement_archive'
        ? m.keylo_approval_execute_archive()
        : m.keylo_approval_execute()
  }
}

function writeApproval(
  org: string,
  id: string,
  action: ApprovalAction,
  comment: string,
  etag: string,
  operation: string,
  proof?: string,
) {
  switch (action) {
    case 'approve':
    case 'reject':
      return keyloClient.decideOrganizationApproval(
        org,
        id,
        { decision: action, ...(comment.trim() ? { comment: comment.trim() } : {}) },
        etag,
        operation,
        proof,
      )
    case 'withdraw':
      return keyloClient.withdrawOrganizationApproval(org, id, etag, operation)
    case 'execute':
      return keyloClient.executeOrganizationApproval(org, id, etag, operation, proof)
  }
}

export function ApprovalsPage({ scope }: { scope: BusinessScope }) {
  const { can } = useOrgAccess()
  const activeOrganization = useKeylo((state) => state.session?.active_organization_id)
  if (
    scope.type !== 'organization' ||
    scope.organizationId !== activeOrganization ||
    !can('organization.announcements.read')
  ) {
    return null
  }
  return <OrganizationApprovals key={scope.organizationId} scope={scope} />
}

function useApprovalReads(
  scope: Extract<BusinessScope, { type: 'organization' }>,
  view: ApprovalView,
  page: number,
  id: string | undefined,
  can: ReturnType<typeof useOrgAccess>['can'],
  handleError: ReturnType<typeof useOrgAccess>['handleError'],
) {
  const version = useKeylo((state) => state.scopeVersion)
  const query = useQuery({
    queryKey: [...businessKey(scope, 'approvals'), version, 'list', view, page],
    enabled:
      can('organization.announcements.read') &&
      (view !== 'assigned' || can('organization.approvals.review')),
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.listOrganizationApprovals(
          scope.organizationId,
          { page, page_size: 20, view },
          signal,
        )
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  const detail = useBusinessDetail(scope, 'approvals', id, (key, signal) =>
    keyloClient.getOrganizationApproval(scope.organizationId, key, signal),
  )
  return { query, detail }
}

function useOrganizationApprovals({
  scope,
}: {
  scope: Extract<BusinessScope, { type: 'organization' }>
}) {
  const [view, setView] = useState<ApprovalView>('requested')
  const [page, setPage] = useState(1)
  const [id, setId] = useState<string>()
  const { can, handleError } = useOrgAccess()
  const { query, detail } = useApprovalReads(scope, view, page, id, can, handleError)
  const writer = useBusinessWrite(scope, 'approvals')
  const session = useKeylo((state) => state.session)
  const [action, setAction] = useState<ApprovalAction>()
  const [actionEtag, setActionEtag] = useState('')
  const [comment, setComment] = useState('')
  const [invalid, setInvalid] = useState(false)
  function currentActions() {
    return detail.data && !detail.isError && !detail.isFetching && session
      ? approvalActions(detail.data.data, {
          userId: session.user.id,
          view,
          canRead: can('organization.announcements.read'),
          canReview: can('organization.approvals.review'),
          canPublish: can('organization.announcements.publish'),
          now: Date.now(),
        })
      : []
  }
  const actions = currentActions()

  function close() {
    if (writer.feedback.busy) {
      return
    }
    setId(undefined)
    setAction(undefined)
    setComment('')
    setInvalid(false)
    writer.feedback.clear()
  }

  function changeView(next: ApprovalView) {
    setView(next)
    setPage(1)
    setId(undefined)
    setAction(undefined)
  }

  function submit() {
    if (
      !id ||
      !action ||
      !detail.data ||
      !currentActions().includes(action) ||
      actionEtag !== detail.data.etag
    ) {
      return
    }
    if ((action === 'approve' || action === 'reject') && !validDecision(action, comment)) {
      setInvalid(true)
      return
    }
    const etag = detail.data.etag
    writer.submit(
      (operation, proof) =>
        writeApproval(scope.organizationId, id, action, comment, etag, operation, proof),
      {
        onSuccess: () => {
          setId(undefined)
          setAction(undefined)
          setComment('')
          setInvalid(false)
        },
        onVerification: () => undefined,
        onConflict: async () => {
          setAction(undefined)
          setComment('')
          return detail.refetch()
        },
      },
    )
  }

  return {
    view,
    page,
    setPage,
    id,
    setId,
    can,
    query,
    detail,
    writer,
    action,
    setAction,
    actionEtag,
    setActionEtag,
    comment,
    setComment,
    invalid,
    setInvalid,
    actions,
    close,
    changeView,
    submit,
  }
}

function OrganizationApprovals({
  scope,
}: {
  scope: Extract<BusinessScope, { type: 'organization' }>
}) {
  const model = useOrganizationApprovals({ scope })
  const { view, page, setPage, id, setId, can, query, writer, setAction, changeView } = model
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)

  return (
    <BusinessPage
      title={m.keylo_approval_page()}
      description={m.keylo_approval_description()}
      actions={
        <>
          <BusinessRefreshButton
            busy={query.isFetching || Boolean(seconds)}
            onRefresh={() => void query.refetch()}
          />
          <Button
            variant={view === 'requested' ? 'default' : 'outline'}
            aria-pressed={view === 'requested'}
            onClick={() => changeView('requested')}
          >
            {m.keylo_approval_requested()}
          </Button>
          {can('organization.approvals.review') && (
            <Button
              variant={view === 'assigned' ? 'default' : 'outline'}
              aria-pressed={view === 'assigned'}
              onClick={() => changeView('assigned')}
            >
              {m.keylo_approval_assigned()}
            </Button>
          )}
        </>
      }
    >
      {!id && <BusinessWriteNotice writer={writer} />}
      {query.isError ? (
        <div className="grid justify-items-start gap-3 px-4 py-6 sm:px-5">
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            variant="outline"
            disabled={Boolean(seconds) || query.isFetching}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        </div>
      ) : (
        <BusinessTable
          list={{ query, page, setPage }}
          emptyAction={<InboxRelatedLinks context="approvals" />}
          columns={[
            { title: m.business_announcement(), render: (item) => item.announcement_id },
            {
              title: m.keylo_approval_kind(),
              render: (item) => announcementApprovalLabel(item.kind),
            },
            { title: m.keylo_approval_requester(), render: (item) => item.requester_id },
            { title: m.keylo_approval_reviewer(), render: (item) => item.reviewer_member_id },
            {
              title: m.business_status(),
              render: (item) => (
                <ListStatus
                  tone={
                    item.status === 'approved'
                      ? 'success'
                      : item.status === 'rejected'
                        ? 'destructive'
                        : item.status === 'pending'
                          ? 'warning'
                          : 'neutral'
                  }
                >
                  {statusLabel(item.status)}
                </ListStatus>
              ),
            },
            {
              title: m.keylo_approval_created(),
              render: (item) => formatDateTime(item.created_at),
            },
          ]}
          actions={(item) => (
            <BusinessDetailButton
              onClick={() => {
                setId(item.id)
                setAction(undefined)
              }}
            />
          )}
        />
      )}
      <ApprovalDialog model={model} />
    </BusinessPage>
  )
}

function ApprovalDialog({ model }: { model: ReturnType<typeof useOrganizationApprovals> }) {
  const { id, writer, close, detail } = model
  const seconds = useRetrySeconds(detail.error, detail.errorUpdatedAt)
  return (
    <BusinessDialog
      open={Boolean(id) && !writer.verifying}
      onClose={close}
      title={m.keylo_approval_page()}
    >
      <BusinessWriteNotice writer={writer} />
      {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
      <ErrorNotice error={detail.error} seconds={seconds} />
      {detail.isError && (
        <Button
          variant="outline"
          disabled={Boolean(seconds) || detail.isFetching}
          onClick={() => void detail.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      )}
      {detail.data && !detail.isError && (
        <>
          <ApprovalSnapshot value={detail.data.data} />
          <ApprovalControls model={model} etag={detail.data.etag} kind={detail.data.data.kind} />
        </>
      )}
    </BusinessDialog>
  )
}

function ApprovalSnapshot({ value }: { value: OrganizationApprovalDetail }) {
  return (
    <>
      <dl className="grid gap-2 text-sm wrap-anywhere">
        <dt>{m.keylo_approval_kind()}</dt>
        <dd>{announcementApprovalLabel(value.kind)}</dd>
        <dt>{m.keylo_approval_requester()}</dt>
        <dd>{value.requester_id}</dd>
        <dt>{m.keylo_approval_reviewer()}</dt>
        <dd>{value.reviewer_member_id}</dd>
        <dt>{m.keylo_approval_version()}</dt>
        <dd>{value.workflow_version}</dd>
        <dt>{m.business_status()}</dt>
        <dd>
          {statusLabel(value.status)} · {executionLabel(value.execution_status)}
        </dd>
        <dt>{m.keylo_approval_created()}</dt>
        <dd>{formatDateTime(value.created_at)}</dd>
        <dt>{m.keylo_approval_expires()}</dt>
        <dd>{formatDateTime(value.expires_at)}</dd>
        {value.decided_at && (
          <>
            <dt>{m.keylo_approval_decided()}</dt>
            <dd>{formatDateTime(value.decided_at)}</dd>
          </>
        )}
        {value.decision_comment && (
          <>
            <dt>{m.keylo_approval_comment()}</dt>
            <dd>{value.decision_comment}</dd>
          </>
        )}
        {value.failure_code && <dd role="alert">{failureLabel(value.failure_code)}</dd>}
      </dl>
      <AnnouncementContents value={value.announcement} />
    </>
  )
}

function ApprovalControls({
  model,
  etag,
  kind,
}: {
  model: ReturnType<typeof useOrganizationApprovals>
  etag: string
  kind: OrganizationApprovalDetail['kind']
}) {
  const {
    writer,
    action,
    setAction,
    comment,
    setComment,
    invalid,
    setInvalid,
    actions,
    actionEtag,
    setActionEtag,
    submit,
  } = model
  return (
    <>
      {action ? (
        <>
          <p>{actionLabel(action, kind)}</p>
          {(action === 'approve' || action === 'reject') && (
            <label className="grid gap-1 text-sm">
              {m.keylo_approval_comment()}
              <textarea
                className="border-input bg-background min-h-24 rounded-md border p-3"
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value)
                  setInvalid(false)
                }}
              />
            </label>
          )}
          {invalid && <p role="alert">{m.business_invalid()}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                writer.feedback.busy ||
                writer.blocked ||
                !actions.includes(action) ||
                actionEtag !== etag
              }
              onClick={submit}
            >
              {m.keylo_approval_confirm()}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setAction(undefined)
                setComment('')
                setInvalid(false)
              }}
            >
              {m.keylo_cancel()}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((next) => (
            <Button
              key={next}
              variant="outline"
              disabled={writer.blocked}
              onClick={() => {
                setActionEtag(etag)
                setAction(next)
              }}
            >
              {actionLabel(next, kind)}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}

function failureLabel(code: 'source_changed' | 'announcement_expired' | 'approval_expired') {
  switch (code) {
    case 'source_changed':
      return m.keylo_approval_source_changed()
    case 'announcement_expired':
      return m.keylo_approval_announcement_expired()
    case 'approval_expired':
      return m.keylo_approval_approval_expired()
  }
}
