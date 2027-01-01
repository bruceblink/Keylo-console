import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { announcementApprovalLabel, reviewerEligible } from './approval-logic'
import { type BusinessScope } from './business-access'
import { BusinessField, BusinessPage, BusinessRefreshButton } from './business-ui'
import { businessKey, BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import type { Member } from './contracts'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { readRoleCatalog } from './member-queries'
import { useOrgAccess } from './org-access'
import { PageLoading } from './page-loading'
import { approvalWorkflowKindSchema, type ApprovalWorkflowKind } from './phase05-contracts'
import { useKeylo } from './store'

async function eligibleReviewers(org: string, signal: AbortSignal) {
  const roles = await readRoleCatalog(org, signal)
  async function readMembers(members: Member[]): Promise<Member[]> {
    if (!members.length) {
      return []
    }
    const batch = await Promise.all(
      members.slice(0, 10).map(async (member) => {
        if (member.status !== 'active') {
          return undefined
        }
        const { data: binding } = await keyloClient.getMemberRoles(org, member.id, signal)
        const assigned = [
          ...roles.filter((role) => binding.role_ids.includes(role.id)),
          ...binding.protected_roles,
        ]
        return reviewerEligible(
          member.status,
          assigned.flatMap((role) => role.permissions),
        )
          ? member
          : undefined
      }),
    )
    const eligible = batch.filter((member): member is Member => member !== undefined)
    return [...eligible, ...(await readMembers(members.slice(10)))]
  }
  async function readPage(page: number): Promise<Member[]> {
    const result = await keyloClient.listOrganizationMembers(org, { page, page_size: 100 }, signal)
    const members = await readMembers(result.items)
    if (page < result.pagination.total_pages) {
      return [...members, ...(await readPage(page + 1))]
    }
    return members
  }
  return readPage(1)
}

export function ApprovalWorkflowPage({ scope }: { scope: BusinessScope }) {
  const [kind, setKind] = useState<ApprovalWorkflowKind>('announcement-publication')
  const { can } = useOrgAccess()
  const activeOrganization = useKeylo((state) => state.session?.active_organization_id)
  if (
    scope.type !== 'organization' ||
    scope.organizationId !== activeOrganization ||
    !can('organization.approvals.manage')
  ) {
    return null
  }
  return (
    <OrganizationWorkflow
      key={`${scope.organizationId}:${kind}`}
      scope={scope}
      kind={kind}
      onKindChange={setKind}
    />
  )
}

function useWorkflowReads(
  scope: Extract<BusinessScope, { type: 'organization' }>,
  kind: ApprovalWorkflowKind,
) {
  const { can, handleError } = useOrgAccess()
  const version = useKeylo((state) => state.scopeVersion)
  const canManage = can('organization.approvals.manage')
  const canReadMembers =
    can('organization.members.read') &&
    can('organization.members.roles.read') &&
    can('organization.roles.read')
  const query = useQuery({
    queryKey: [...businessKey(scope, 'approval-workflow'), version, 'workflow', kind],
    enabled: canManage,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      try {
        return await keyloClient.getAnnouncementApprovalWorkflow(scope.organizationId, signal, kind)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  const members = useQuery({
    queryKey: [...businessKey(scope, 'approval-workflow'), version, 'reviewers'],
    enabled: canManage && canReadMembers,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      try {
        return await eligibleReviewers(scope.organizationId, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  return { canReadMembers, canManage, query, members }
}

function useOrganizationWorkflow(
  scope: Extract<BusinessScope, { type: 'organization' }>,
  kind: ApprovalWorkflowKind,
) {
  const { canReadMembers, canManage, query, members } = useWorkflowReads(scope, kind)
  const [selected, setSelected] = useState<string>()
  const [confirmation, setConfirmation] = useState<{
    action: 'publish' | 'deactivate'
    etag: string
  }>()
  const writer = useBusinessWrite(scope, 'approval-workflow')
  const workflow = query.data?.data
  const reviewer = selected ?? workflow?.draft?.reviewer_member_id ?? ''
  const changed = reviewer.trim() !== (workflow?.draft?.reviewer_member_id ?? '')
  const eligible =
    !canReadMembers ||
    (!members.isError &&
      !members.isFetching &&
      Boolean(members.data?.some((m) => m.id === reviewer)))
  const ready = Boolean(
    canManage &&
    query.data &&
    !query.isError &&
    !query.isFetching &&
    !writer.feedback.busy &&
    !writer.blocked,
  )

  function save() {
    if (!ready || !query.data || !reviewer.trim() || !changed || !eligible) {
      return
    }
    const etag = query.data.etag
    writer.submit(
      (operation, proof) =>
        keyloClient.replaceAnnouncementApprovalDraft(
          scope.organizationId,
          { reviewer_member_id: reviewer.trim() },
          etag,
          operation,
          proof,
          kind,
        ),
      {
        onSuccess: () => setSelected(undefined),
        onVerification: () => undefined,
        onConflict: async () => {
          setSelected(undefined)
          setConfirmation(undefined)
          return query.refetch()
        },
      },
    )
  }

  function confirm() {
    if (!ready || !query.data || !confirmation || confirmation.etag !== query.data.etag) {
      return
    }
    const etag = query.data.etag
    const action = confirmation.action
    if (action === 'publish' && (!workflow?.draft || changed || !eligible)) {
      return
    }
    if (action === 'deactivate' && !workflow?.active) {
      return
    }
    writer.submit(
      (operation, proof) =>
        action === 'publish'
          ? keyloClient.publishAnnouncementApprovalWorkflow(
              scope.organizationId,
              etag,
              operation,
              proof,
              kind,
            )
          : keyloClient.deactivateAnnouncementApprovalWorkflow(
              scope.organizationId,
              etag,
              operation,
              proof,
              kind,
            ),
      {
        onSuccess: () => {
          setConfirmation(undefined)
          setSelected(undefined)
        },
        onVerification: () => undefined,
        onConflict: async () => {
          setConfirmation(undefined)
          setSelected(undefined)
          return query.refetch()
        },
      },
    )
  }

  return {
    canReadMembers,
    query,
    members,
    writer,
    workflow,
    reviewer,
    changed,
    eligible,
    ready,
    selected,
    setSelected,
    confirmation,
    setConfirmation,
    save,
    confirm,
  }
}

function ReviewerField({
  canReadMembers,
  members,
  reviewer,
  ready,
  onChange,
}: {
  canReadMembers: boolean
  members: ReturnType<typeof useWorkflowReads>['members']
  reviewer: string
  ready: boolean
  onChange: (value: string) => void
}) {
  const seconds = useRetrySeconds(members.error, members.errorUpdatedAt)
  return (
    <>
      <BusinessField
        id="approval-reviewer"
        label={
          canReadMembers ? m.keylo_approval_workflow_select() : m.keylo_approval_workflow_manual()
        }
      >
        {canReadMembers ? (
          <select
            id="approval-reviewer"
            className="border-input bg-background h-10 rounded-md border px-3"
            value={reviewer}
            disabled={!ready || members.isPending || members.isError}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">—</option>
            {reviewer && !members.data?.some((member) => member.id === reviewer) && (
              <option value={reviewer}>{reviewer}</option>
            )}
            {members.data?.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {member.id}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id="approval-reviewer"
            value={reviewer}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </BusinessField>
      {canReadMembers && members.isPending && <p role="status">{m.keylo_loading()}</p>}
      {canReadMembers && <ErrorNotice error={members.error} seconds={seconds} />}
      {canReadMembers && members.isError && (
        <Button
          variant="outline"
          disabled={Boolean(seconds) || members.isFetching}
          onClick={() => void members.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      )}
    </>
  )
}

function WorkflowKindField({
  kind,
  disabled,
  onKindChange,
}: {
  kind: ApprovalWorkflowKind
  disabled: boolean
  onKindChange: (kind: ApprovalWorkflowKind) => void
}) {
  return (
    <BusinessField id="approval-workflow-kind" label={m.keylo_approval_kind()}>
      <select
        id="approval-workflow-kind"
        className="border-input bg-background h-10 rounded-md border px-3"
        disabled={disabled}
        value={kind}
        onChange={(event) => {
          const selected = approvalWorkflowKindSchema.safeParse(event.target.value)
          if (selected.success) {
            onKindChange(selected.data)
          }
        }}
      >
        <option value="announcement-publication">
          {announcementApprovalLabel('announcement_publish')}
        </option>
        <option value="announcement-archival">
          {announcementApprovalLabel('announcement_archive')}
        </option>
      </select>
    </BusinessField>
  )
}

function WorkflowActions({
  canSave,
  canPublish,
  canDeactivate,
  onSave,
  onPublish,
  onDeactivate,
}: {
  canSave: boolean
  canPublish: boolean
  canDeactivate: boolean
  onSave: () => void
  onPublish: () => void
  onDeactivate: () => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={!canSave} onClick={onSave}>
        {m.keylo_approval_workflow_save()}
      </Button>
      <Button variant="outline" disabled={!canPublish} onClick={onPublish}>
        {m.keylo_approval_workflow_publish()}
      </Button>
      <Button variant="outline" disabled={!canDeactivate} onClick={onDeactivate}>
        {m.keylo_approval_workflow_deactivate()}
      </Button>
    </div>
  )
}

function OrganizationWorkflow({
  scope,
  kind,
  onKindChange,
}: {
  scope: Extract<BusinessScope, { type: 'organization' }>
  kind: ApprovalWorkflowKind
  onKindChange: (kind: ApprovalWorkflowKind) => void
}) {
  const {
    canReadMembers,
    query,
    members,
    writer,
    workflow,
    reviewer,
    changed,
    eligible,
    ready,
    setSelected,
    confirmation,
    setConfirmation,
    save,
    confirm,
  } = useOrganizationWorkflow(scope, kind)
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)

  return (
    <BusinessPage
      title={m.keylo_approval_workflow_page()}
      description={m.keylo_approval_workflow_description()}
      actions={
        <BusinessRefreshButton
          busy={query.isFetching || writer.feedback.busy || Boolean(seconds)}
          onRefresh={() => void query.refetch()}
        />
      }
    >
      <div className="min-w-0 px-4 pt-4 sm:px-5">
        <WorkflowKindField
          kind={kind}
          disabled={writer.feedback.busy || writer.verifying || writer.blocked}
          onKindChange={onKindChange}
        />
      </div>
      <BusinessWriteNotice writer={writer} />
      {query.isPending && <PageLoading />}
      <ErrorNotice error={query.error} seconds={seconds} />
      {query.isError && (
        <Button
          variant="outline"
          disabled={Boolean(seconds) || query.isFetching}
          onClick={() => void query.refetch()}
        >
          {m.keylo_retry()}
        </Button>
      )}
      {workflow && !query.isError && (
        <div className="grid min-w-0 gap-4 p-4 sm:px-5">
          <p role="status">
            {workflow.active
              ? `${m.keylo_approval_workflow_active()} · ${m.keylo_approval_version()} ${workflow.active.version} · ${workflow.active.reviewer_member_id}`
              : m.keylo_approval_workflow_inactive()}
          </p>
          <p>
            {m.keylo_approval_workflow_draft()} · {workflow.draft?.reviewer_member_id ?? '—'}
          </p>
          <ReviewerField
            canReadMembers={canReadMembers}
            members={members}
            reviewer={reviewer}
            ready={ready}
            onChange={(value) => {
              setSelected(value)
              setConfirmation(undefined)
            }}
          />
          <p className="text-muted-foreground text-sm">{m.keylo_approval_workflow_hint()}</p>
          <WorkflowActions
            canSave={ready && changed && Boolean(reviewer.trim()) && eligible}
            canPublish={ready && Boolean(workflow.draft) && !changed && eligible}
            canDeactivate={ready && Boolean(workflow.active)}
            onSave={save}
            onPublish={() =>
              query.data && setConfirmation({ action: 'publish', etag: query.data.etag })
            }
            onDeactivate={() =>
              query.data && setConfirmation({ action: 'deactivate', etag: query.data.etag })
            }
          />
          {confirmation && (
            <div className="flex flex-wrap items-center gap-2">
              <p>
                {confirmation.action === 'publish'
                  ? m.keylo_approval_workflow_publish()
                  : m.keylo_approval_workflow_deactivate()}
              </p>
              <Button disabled={!ready || confirmation.etag !== query.data?.etag} onClick={confirm}>
                {m.keylo_approval_confirm()}
              </Button>
              <Button variant="outline" onClick={() => setConfirmation(undefined)}>
                {m.keylo_cancel()}
              </Button>
            </div>
          )}
        </div>
      )}
    </BusinessPage>
  )
}
