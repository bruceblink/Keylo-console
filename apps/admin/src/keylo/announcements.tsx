import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { useAnnouncementApproval } from './announcement-approval'
import { AnnouncementContents, AnnouncementEditor, statusLabel } from './announcement-editor'
export { AnnouncementContents } from './announcement-editor'
import {
  announcementExpired,
  announcementTransitions,
  validAnnouncementTimes,
} from './announcement-logic'
import { type BusinessScope } from './business-access'
import {
  announcementWriteSchema,
  type Announcement,
  type AnnouncementStatus,
  type AnnouncementWrite,
} from './business-contracts'
import {
  BusinessDetailButton,
  BusinessEditButton,
  BusinessDialog,
  BusinessPage,
  BusinessRefreshButton,
  BusinessTable,
  useBusinessAccess,
  useBusinessDetail,
  useBusinessDetailAction,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { KeyloError, keyloClient } from './client'
import { announcementStatusOptions, DirectoryListFilter } from './directory-list-filter'
import type { DirectoryAnnouncement } from './directory-query'
import { ErrorNotice } from './feedback'
import { ListStatus } from './list-panel'

const emptyAnnouncement = (): AnnouncementWrite => ({
  title: '',
  body: '',
  audience: 'all',
  starts_at: null,
  ends_at: null,
})

function actionLabel(status: AnnouncementStatus) {
  switch (status) {
    case 'draft':
      return m.business_to_draft()
    case 'published':
      return m.business_publish()
    case 'withdrawn':
      return m.business_withdraw()
    case 'archived':
      return m.business_archive()
  }
}

function writeAnnouncement(
  scope: BusinessScope,
  request: {
    mode: 'detail' | 'edit' | 'create' | 'status' | undefined
    id: string | undefined
    target: AnnouncementStatus | undefined
    etag: string
    body: AnnouncementWrite | undefined
  },
  operationId: string,
  proof?: string,
) {
  const { mode, id, target, etag, body } = request
  if (mode === 'status' && id && target) {
    return scope.type === 'platform'
      ? keyloClient.setPlatformAnnouncementStatus(id, { status: target }, etag, operationId, proof)
      : keyloClient.setOrganizationAnnouncementStatus(
          scope.organizationId,
          id,
          { status: target },
          etag,
          operationId,
          proof,
        )
  }
  if (!body) {
    throw new Error('公告输入无效')
  }
  if (mode === 'create') {
    return scope.type === 'platform'
      ? keyloClient.createPlatformAnnouncement(body, operationId, proof)
      : keyloClient.createOrganizationAnnouncement(scope.organizationId, body, operationId, proof)
  }
  if (!id) {
    throw new Error('缺少公告标识')
  }
  return scope.type === 'platform'
    ? keyloClient.replacePlatformAnnouncement(id, body, etag, operationId, proof)
    : keyloClient.replaceOrganizationAnnouncement(
        scope.organizationId,
        id,
        body,
        etag,
        operationId,
        proof,
      )
}

function canSaveAnnouncement(
  mode: 'detail' | 'edit' | 'create' | 'status' | undefined,
  target: AnnouncementStatus | undefined,
  current: Announcement | undefined,
) {
  if (mode === 'status') {
    return Boolean(
      target &&
      current &&
      announcementTransitions(current.status).includes(target) &&
      !(target === 'published' && announcementExpired(current.ends_at)),
    )
  }
  return mode === 'create' || (mode === 'edit' && current?.status === 'draft')
}

function submitAnnouncement(options: {
  scope: BusinessScope
  writer: ReturnType<typeof useBusinessWrite>
  mode: 'detail' | 'edit' | 'create' | 'status' | undefined
  id?: string
  target?: AnnouncementStatus
  etag: string
  draft: AnnouncementWrite
  current?: Announcement
  invalid: () => void
  resetConfirm: () => void
  onSuccess: () => void
  onVerification: () => void
  onConflict: () => Promise<void>
}) {
  const { scope, writer, mode, id, target, etag, draft, current } = options
  const parsed = announcementWriteSchema.safeParse(draft)
  if (
    (mode !== 'create' && !etag) ||
    !canSaveAnnouncement(mode, target, current) ||
    (mode !== 'status' &&
      (!parsed.success || !validAnnouncementTimes(draft.starts_at, draft.ends_at)))
  ) {
    options.invalid()
    return
  }
  options.resetConfirm()
  writer.submit(
    (operationId, proof) =>
      writeAnnouncement(
        scope,
        { mode, id, target, etag, body: parsed.success ? parsed.data : undefined },
        operationId,
        proof,
      ),
    {
      onSuccess: options.onSuccess,
      onVerification: options.onVerification,
      onConflict: options.onConflict,
    },
  )
}

function useAnnouncementRecords(scope: BusinessScope) {
  const [id, setId] = useState<string>()
  const [etag, setEtag] = useState('')
  const [latest, setLatest] = useState<{ data: Announcement; etag: string }>()
  const [filters, setFilters] = useState<DirectoryAnnouncement>({})
  const list = useBusinessList(
    scope,
    'announcements',
    (page, signal) =>
      scope.type === 'platform'
        ? keyloClient.listPlatformAnnouncements({ ...filters, page, page_size: 20 }, signal)
        : keyloClient.listOrganizationAnnouncements(
            scope.organizationId,
            { ...filters, page, page_size: 20 },
            signal,
          ),
    [filters],
  )
  const detail = useBusinessDetail(scope, 'announcements', id, (key, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformAnnouncement(key, signal)
      : keyloClient.getOrganizationAnnouncement(scope.organizationId, key, signal),
  )
  function applyFilters(next: DirectoryAnnouncement) {
    setFilters(next)
    list.setPage(1)
  }
  return { list, detail, id, setId, etag, setEtag, latest, setLatest, filters, applyFilters }
}

function useAnnouncementsPage(scope: BusinessScope) {
  const access = useBusinessAccess(scope, 'announcements')
  const writer = useBusinessWrite(scope, 'announcements')
  const [mode, setMode] = useState<'detail' | 'edit' | 'create' | 'status'>()
  const [draft, setDraft] = useState<AnnouncementWrite>(emptyAnnouncement)
  const [target, setTarget] = useState<AnnouncementStatus>()
  const [invalid, setInvalid] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const records = useAnnouncementRecords(scope)
  const { detail, id, setId, etag, setEtag, setLatest } = records
  const editAction = useBusinessDetailAction(scope, 'announcements', (key, signal) =>
    scope.type === 'platform'
      ? keyloClient.getPlatformAnnouncement(key, signal)
      : keyloClient.getOrganizationAnnouncement(scope.organizationId, key, signal),
  )
  const { submitApproval, approvalChanged, checkingApproval, resetApproval } =
    useAnnouncementApproval({
      scope,
      id,
      etag,
      detail,
      access,
      writer,
      onSuccess: () => {
        setMode(undefined)
        setId(undefined)
        setConfirm(false)
      },
      onVerification: () => setConfirm(false),
    })
  function close() {
    if (writer.feedback.busy) {
      return
    }
    setMode(undefined)
    setId(undefined)
    setTarget(undefined)
    setLatest(undefined)
    setConfirm(false)
    setInvalid(false)
    resetApproval()
    writer.feedback.clear()
  }
  function edit(record = detail.data) {
    if (!record || record.data.status !== 'draft' || !access.can('write')) {
      return
    }
    const { title, body, audience, starts_at, ends_at } = record.data
    setDraft({ title, body, audience, starts_at, ends_at })
    setEtag(record.etag)
    setMode('edit')
  }
  function status(next: AnnouncementStatus) {
    if (!detail.data) {
      return
    }
    setEtag(detail.data.etag)
    setTarget(next)
    setMode('status')
    setConfirm(false)
    resetApproval()
  }
  function save() {
    submitAnnouncement({
      scope,
      writer,
      mode,
      id,
      target,
      etag,
      draft,
      current: detail.data?.data,
      invalid: () => setInvalid(true),
      onSuccess: () => {
        setMode(undefined)
        setId(undefined)
        setConfirm(false)
      },
      onVerification: () => setConfirm(false),
      onConflict: async () => {
        setEtag('')
        await reloadLatest()
        setConfirm(false)
      },
      resetConfirm: () => setConfirm(false),
    })
  }
  async function reloadLatest() {
    const result = await detail.refetch()
    setLatest(result.isSuccess ? result.data : undefined)
  }
  return {
    ...records,
    access,
    writer,
    editAction,
    mode,
    setMode,
    draft,
    setDraft,
    target,
    setTarget,
    invalid,
    setInvalid,
    confirm,
    setConfirm,
    close,
    edit,
    status,
    save,
    reloadLatest,
    submitApproval,
    approvalChanged,
    checkingApproval,
  }
}

export function AnnouncementsPage({ scope }: { scope: BusinessScope }) {
  const model = useAnnouncementsPage(scope)
  const { access, writer, setId, mode, setMode, setDraft, setLatest, setInvalid, list } = model
  return (
    <BusinessPage
      title={m.business_announcements()}
      description={m.business_announcement_intro()}
      actions={
        <div className="flex flex-wrap gap-2">
          <BusinessRefreshButton
            busy={list.query.isFetching}
            onRefresh={() => void list.query.refetch()}
          />
          {access.can('write') && (
            <Button
              onClick={() => {
                setId(undefined)
                setDraft(emptyAnnouncement())
                setLatest(undefined)
                setInvalid(false)
                setMode('create')
              }}
            >
              {m.business_create()}
            </Button>
          )}
        </div>
      }
    >
      {!mode && <BusinessWriteNotice writer={writer} />}
      <ErrorNotice error={model.editAction.feedback.error} />
      <DirectoryListFilter
        label={m.keylo_directory_announcement_search()}
        value={model.filters}
        options={announcementStatusOptions()}
        onApply={model.applyFilters}
      />
      <BusinessTable
        list={list}
        columns={[
          { title: m.business_title(), render: (item) => item.title },
          {
            title: m.business_status(),
            render: (item) => (
              <ListStatus
                tone={
                  item.status === 'published'
                    ? 'success'
                    : item.status === 'draft'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {statusLabel(item.status)}
              </ListStatus>
            ),
          },
          {
            title: m.business_audience(),
            render: (item) => (item.audience === 'all' ? m.business_all() : m.business_managers()),
          },
        ]}
        actions={(item) => (
          <>
            <BusinessDetailButton
              onClick={() => {
                setId(item.id)
                setMode('detail')
              }}
            />
            {access.can('write') && item.status === 'draft' && (
              <BusinessEditButton
                disabled={model.editAction.feedback.busy}
                onClick={() =>
                  model.editAction.open(item.id, (record) => {
                    setId(item.id)
                    model.edit(record)
                  })
                }
              />
            )}
          </>
        )}
      />
      <AnnouncementDialog model={model} />
    </BusinessPage>
  )
}

function AnnouncementDetail({ model }: { model: ReturnType<typeof useAnnouncementsPage> }) {
  const { mode, detail, access, edit, status } = model
  return (
    <>
      {mode === 'detail' && (
        <>
          {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
          <ErrorNotice error={detail.error} />
          {detail.data && (
            <>
              <AnnouncementContents value={detail.data.data} />
              <div className="flex flex-wrap gap-2">
                {detail.data.data.status === 'draft' && access.can('write') && (
                  <Button onClick={() => edit()}>{m.business_edit()}</Button>
                )}
                {access.can('publish') &&
                  announcementTransitions(detail.data.data.status).map((next) => (
                    <Button
                      key={next}
                      variant="outline"
                      disabled={
                        next === 'published' && announcementExpired(detail.data!.data.ends_at)
                      }
                      onClick={() => status(next)}
                    >
                      {actionLabel(next)}
                    </Button>
                  ))}
              </div>
            </>
          )}
          {detail.data?.data.status === 'draft' &&
            announcementExpired(detail.data.data.ends_at) && (
              <p className="text-muted-foreground">{m.business_announcement_expired()}</p>
            )}
        </>
      )}
    </>
  )
}

function AnnouncementDialog({ model }: { model: ReturnType<typeof useAnnouncementsPage> }) {
  const { writer, mode, draft, setDraft, latest, setInvalid, setConfirm, detail, close } = model
  const editing = mode === 'edit' || mode === 'create'
  return (
    <BusinessDialog
      open={Boolean(mode) && !writer.verifying}
      onClose={close}
      title={editing ? m.business_edit() : m.business_announcement()}
    >
      <BusinessWriteNotice writer={writer} />
      {(mode === 'edit' || mode === 'status') && !model.etag && !latest && (
        <ErrorNotice error={detail.error} onRetry={() => void model.reloadLatest()} />
      )}
      <AnnouncementDetail model={model} />
      {editing && (
        <AnnouncementEditor
          value={draft}
          change={(value) => {
            setDraft(value)
            setConfirm(false)
            setInvalid(false)
          }}
        />
      )}
      <AnnouncementDialogActions model={model} />
    </BusinessDialog>
  )
}

function AnnouncementDialogActions({ model }: { model: ReturnType<typeof useAnnouncementsPage> }) {
  const {
    writer,
    mode,
    target,
    invalid,
    latest,
    setEtag,
    setLatest,
    detail,
    save,
    access,
    submitApproval,
    approvalChanged,
    checkingApproval,
    confirm,
    setConfirm,
    draft,
    setInvalid,
  } = model
  const editing = mode === 'edit' || mode === 'create'
  const needsApproval =
    writer.scope.type === 'organization' &&
    mode === 'status' &&
    (target === 'published' || target === 'archived') &&
    writer.feedback.error instanceof KeyloError &&
    writer.feedback.error.code === 'approval_required'
  return (
    <>
      {mode === 'status' && target && <p>{actionLabel(target)}</p>}
      {needsApproval && access.can('read') && access.can('publish') && (
        <div className="grid gap-3">
          <p>
            {target === 'archived'
              ? m.keylo_approval_archive_submit_hint()
              : m.keylo_approval_submit_hint()}
          </p>
          {approvalChanged && <p role="alert">{m.keylo_approval_changed()}</p>}
          <Button
            disabled={
              writer.feedback.busy ||
              writer.blocked ||
              checkingApproval ||
              detail.isFetching ||
              approvalChanged
            }
            onClick={() =>
              void submitApproval(
                target === 'archived' ? 'announcement_archive' : 'announcement_publish',
              )
            }
          >
            {m.keylo_approval_submit()}
          </Button>
        </div>
      )}
      {invalid && <p role="alert">{m.business_invalid()}</p>}
      {latest && (
        <div className="grid gap-2">
          <p>{m.business_latest()}</p>
          <AnnouncementContents value={latest.data} />
          <Button
            variant="outline"
            onClick={() => {
              setEtag(latest.etag)
              setLatest(undefined)
            }}
          >
            {m.business_confirm()}
          </Button>
        </div>
      )}
      {!needsApproval &&
        (editing || mode === 'status') &&
        (confirm || mode === 'status' ? (
          <Button
            disabled={
              writer.feedback.busy ||
              writer.blocked ||
              Boolean(latest) ||
              (mode !== 'create' &&
                (!model.etag || !canSaveAnnouncement(mode, target, detail.data?.data)))
            }
            onClick={save}
          >
            {m.business_confirm()}
          </Button>
        ) : (
          <Button
            disabled={
              writer.feedback.busy ||
              writer.blocked ||
              Boolean(latest) ||
              (mode !== 'create' &&
                (!model.etag || !canSaveAnnouncement(mode, target, detail.data?.data)))
            }
            onClick={() => {
              const valid =
                announcementWriteSchema.safeParse(draft).success &&
                validAnnouncementTimes(draft.starts_at, draft.ends_at)
              setInvalid(!valid)
              if (valid) {
                setConfirm(true)
              }
            }}
          >
            {m.business_save()}
          </Button>
        ))}
    </>
  )
}
