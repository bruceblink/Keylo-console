import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { type BusinessScope } from './business-access'
import {
  BusinessDetailButton,
  BusinessDialog,
  BusinessField,
  BusinessPage,
  BusinessRefreshButton,
  BusinessTable,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { DirectoryListFilter } from './directory-list-filter'
import type { DirectoryPage } from './directory-query'
import { ErrorNotice, useFeedback } from './feedback'
import { useFileDeletion, type FileDetail } from './file-deletion'
import { useOperationScope } from './member-write'
import { useKeylo } from './store'
import { fileUploadInput } from './transfer-logic'
import { useTransferAccess, useTransferDownload } from './transfer-ui'

export function FilesPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const access = useTransferAccess(scope)
  if (scope.type !== 'organization' || !access.can('organization.files.read')) {
    return null
  }
  return (
    <OrganizationFiles
      key={`${scope.organizationId}:${version}`}
      scope={scope}
      org={scope.organizationId}
    />
  )
}

function FileUploadDialog({
  open,
  showNotice,
  close,
  writer,
  preparation,
  invalid,
  hasFile,
  changeFile,
  submit,
}: {
  open: boolean
  showNotice: boolean
  close: () => void
  writer: ReturnType<typeof useBusinessWrite>
  preparation: ReturnType<typeof useFeedback>
  invalid: boolean
  hasFile: boolean
  changeFile: (file: File | undefined) => void
  submit: () => void
}) {
  return (
    <BusinessDialog open={open} onClose={close} title={m.keylo_transfer_upload()}>
      {showNotice && <BusinessWriteNotice writer={writer} />}
      <BusinessField id="keylo-file-upload" label={m.keylo_transfer_file()}>
        <Input
          id="keylo-file-upload"
          type="file"
          accept=".txt,.csv"
          onChange={(event) => changeFile(event.target.files?.[0])}
        />
      </BusinessField>
      {invalid && <p role="alert">{m.keylo_transfer_file_invalid()}</p>}
      <ErrorNotice error={preparation.error} />
      <Button
        disabled={!hasFile || preparation.busy || writer.feedback.busy || writer.blocked}
        onClick={submit}
      >
        {m.keylo_transfer_upload()}
      </Button>
    </BusinessDialog>
  )
}

function FileDetailsDialog({
  open,
  close,
  detail,
  canDownload,
  canDelete,
  deleting,
  confirmation,
  needsRefresh,
  requestDelete,
  cancelDelete,
  confirmDelete,
  refresh,
  download,
  org,
}: {
  open: boolean
  close: () => void
  detail: ReturnType<typeof useBusinessDetail<FileDetail>>
  canDownload: boolean
  canDelete: boolean
  deleting: ReturnType<typeof useBusinessWrite>
  confirmation?: FileDetail
  needsRefresh: boolean
  requestDelete: () => void
  cancelDelete: () => void
  confirmDelete: () => void
  refresh: () => void
  download: ReturnType<typeof useTransferDownload>
  org: string
}) {
  return (
    <BusinessDialog
      open={open && !deleting.verifying}
      onClose={close}
      title={confirmation ? m.keylo_transfer_delete_file() : m.keylo_transfer_file()}
    >
      <BusinessWriteNotice writer={deleting} />
      {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
      <ErrorNotice error={detail.error} />
      {detail.data && (
        <>
          <p className="wrap-anywhere">{(confirmation ?? detail.data).data.name}</p>
          <p className="tabular-nums">
            {(confirmation ?? detail.data).data.media_type} ·{' '}
            {(confirmation ?? detail.data).data.size_bytes} B ·{' '}
            {formatDateTime((confirmation ?? detail.data).data.created_at)}
          </p>
          {!confirmation && canDownload && (
            <Button
              variant="outline"
              disabled={download.feedback.busy}
              onClick={() =>
                download.download((signal) =>
                  keyloClient.downloadOrganizationFile(org, detail.data!.data.id, signal),
                )
              }
            >
              {m.keylo_transfer_download()}
            </Button>
          )}
          {!confirmation && canDelete && (
            <Button
              variant="destructive"
              disabled={needsRefresh || detail.isFetching || !detail.isSuccess || deleting.blocked}
              onClick={requestDelete}
            >
              {m.keylo_transfer_delete_file()}
            </Button>
          )}
          {confirmation && (
            <>
              <p>{m.keylo_transfer_delete_confirm()}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  disabled={!canDelete || deleting.feedback.busy || deleting.blocked}
                  onClick={confirmDelete}
                >
                  {m.keylo_transfer_confirm_delete()}
                </Button>
                <Button variant="outline" disabled={deleting.feedback.busy} onClick={cancelDelete}>
                  {m.keylo_cancel()}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {needsRefresh && (
        <Button variant="outline" disabled={detail.isFetching} onClick={refresh}>
          {m.keylo_transfer_refresh()}
        </Button>
      )}
      <ErrorNotice error={download.feedback.error} seconds={download.feedback.seconds} />
    </BusinessDialog>
  )
}

function FileList({
  list,
  select,
  canDownload,
  download,
  org,
}: {
  list: ReturnType<typeof useBusinessList<FileDetail['data']>>
  select: (id: string) => void
  canDownload: boolean
  download: ReturnType<typeof useTransferDownload>
  org: string
}) {
  return (
    <BusinessTable
      list={list}
      columns={[
        { title: m.business_name(), render: (item) => item.name },
        {
          title: m.keylo_transfer_size(),
          render: (item) => <span className="tabular-nums">{item.size_bytes}</span>,
        },
        {
          title: m.keylo_transfer_created(),
          render: (item) => <span className="tabular-nums">{formatDateTime(item.created_at)}</span>,
        },
      ]}
      actions={(item) => (
        <>
          <BusinessDetailButton onClick={() => select(item.id)} />
          {canDownload && (
            <Button
              variant="outline"
              disabled={download.feedback.busy}
              onClick={() =>
                download.download((signal) =>
                  keyloClient.downloadOrganizationFile(org, item.id, signal),
                )
              }
            >
              {m.keylo_transfer_download()}
            </Button>
          )}
        </>
      )}
    />
  )
}

function useFileDirectory(scope: BusinessScope, org: string, id: string | undefined) {
  const [filters, setFilters] = useState<DirectoryPage>({})
  const list = useBusinessList(
    scope,
    'files',
    (page, signal) =>
      keyloClient.listOrganizationFiles(org, { ...filters, page, page_size: 20 }, signal),
    [filters],
  )
  const detail = useBusinessDetail(scope, 'files', id, (fileId, signal) =>
    keyloClient.getOrganizationFile(org, fileId, signal),
  )
  function applyFilters(next: DirectoryPage) {
    setFilters(next)
    list.setPage(1)
  }
  return { list, detail, filters, applyFilters }
}

function useFileUpload(scope: BusinessScope, org: string) {
  const access = useTransferAccess(scope)
  const writer = useBusinessWrite(scope, 'files')
  const [upload, setUpload] = useState(false)
  const [file, setFile] = useState<File>()
  const [invalid, setInvalid] = useState(false)
  const preparation = useFeedback()
  const begin = useOperationScope()
  function reset() {
    setUpload(false)
    setFile(undefined)
    setInvalid(false)
    preparation.clear()
  }
  function submit() {
    if (!file || !access.can('organization.files.write')) {
      return
    }
    void preparation.run(async () => {
      const operation = begin()
      try {
        const input = await fileUploadInput(file)
        operation.check()
        if (!input) {
          setInvalid(true)
          return
        }
        writer.submit(
          (operationId, proof) =>
            keyloClient.createOrganizationFile(org, input, operationId, proof),
          {
            onSuccess: () => {
              setUpload(false)
              setFile(undefined)
            },
            onVerification: () => undefined,
            onConflict: async () => undefined,
          },
        )
      } finally {
        operation.end()
      }
    })
  }
  return {
    access,
    writer,
    upload,
    setUpload,
    file,
    setFile,
    invalid,
    setInvalid,
    preparation,
    reset,
    submit,
  }
}

function OrganizationFiles({ scope, org }: { scope: BusinessScope; org: string }) {
  const {
    access,
    writer,
    upload,
    setUpload,
    file,
    setFile,
    invalid,
    setInvalid,
    preparation,
    reset,
    submit,
  } = useFileUpload(scope, org)
  const [id, setId] = useState<string>()
  const download = useTransferDownload()
  const { list, detail, filters, applyFilters } = useFileDirectory(scope, org, id)
  const deletion = useFileDeletion({ scope, org, id, setId, list, detail })
  function close() {
    if (writer.feedback.busy || deletion.writer.feedback.busy || preparation.busy) {
      return
    }
    setId(undefined)
    reset()
    deletion.reset()
    download.feedback.clear()
  }
  return (
    <BusinessPage
      title={m.keylo_transfer_files()}
      description={m.keylo_transfer_files_intro()}
      actions={
        <div className="flex flex-wrap gap-2">
          <BusinessRefreshButton
            busy={list.query.isFetching}
            onRefresh={() => void list.query.refetch()}
          />
          {access.can('organization.files.write') && (
            <Button
              onClick={() => {
                writer.feedback.clear()
                setUpload(true)
              }}
            >
              {m.keylo_transfer_upload()}
            </Button>
          )}
        </div>
      }
    >
      {!upload && <BusinessWriteNotice writer={writer} />}
      {!id && <BusinessWriteNotice writer={deletion.writer} />}
      <DirectoryListFilter
        label={m.keylo_directory_file_search()}
        value={filters}
        onApply={applyFilters}
      />
      {!id && <ErrorNotice error={download.feedback.error} seconds={download.feedback.seconds} />}
      <FileList
        list={list}
        select={setId}
        canDownload={access.can('organization.files.download')}
        download={download}
        org={org}
      />
      <FileDetailsDialog
        open={Boolean(id)}
        close={close}
        detail={detail}
        canDownload={access.can('organization.files.download')}
        canDelete={access.can('organization.files.delete')}
        deleting={deletion.writer}
        confirmation={deletion.confirmation}
        needsRefresh={deletion.needsRefresh}
        requestDelete={deletion.request}
        cancelDelete={deletion.cancel}
        confirmDelete={deletion.confirm}
        refresh={() => void deletion.refresh()}
        download={download}
        org={org}
      />
      <FileUploadDialog
        open={upload && !writer.verifying}
        showNotice={upload}
        close={close}
        writer={writer}
        preparation={preparation}
        invalid={invalid}
        hasFile={Boolean(file)}
        changeFile={(next) => {
          setFile(next)
          setInvalid(false)
        }}
        submit={submit}
      />
    </BusinessPage>
  )
}
