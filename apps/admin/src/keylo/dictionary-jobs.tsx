import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { useEffect, useState, type ReactNode } from 'react'

import { type BusinessScope } from './business-access'
import {
  BusinessDetailButton,
  BusinessDialog,
  BusinessPage,
  BusinessTable,
  useBusinessDetail,
  useBusinessList,
} from './business-ui'
import { BusinessWriteNotice, useBusinessWrite } from './business-write'
import { keyloClient } from './client'
import { ErrorNotice } from './feedback'
import { ListStatus } from './list-panel'
import { useKeylo } from './store'
import {
  jobErrorLabels,
  jobKindLabel,
  jobStatusLabels,
  useTransferAccess,
  useTransferDownload,
} from './transfer-ui'

export function DictionaryJobsPage({ scope }: { scope: BusinessScope }) {
  const version = useKeylo((state) => state.scopeVersion)
  const access = useTransferAccess(scope)
  if (
    scope.type !== 'organization' ||
    (!access.can('organization.dictionaries.export') &&
      !access.can('organization.dictionaries.import'))
  ) {
    return null
  }
  return (
    <OrganizationJobs
      key={`${scope.organizationId}:${version}`}
      scope={scope}
      org={scope.organizationId}
    />
  )
}

type Job = Awaited<ReturnType<typeof keyloClient.getOrganizationJob>>

function jobColumns(): { title: string; render: (item: Job) => ReactNode }[] {
  return [
    { title: m.business_code(), render: (item) => item.dictionary_code },
    { title: m.keylo_transfer_kind(), render: (item) => jobKindLabel(item.kind) },
    {
      title: m.business_status(),
      render: (item) => (
        <ListStatus
          tone={
            item.status === 'succeeded'
              ? 'success'
              : item.status === 'failed'
                ? 'destructive'
                : item.status === 'cancelled'
                  ? 'neutral'
                  : 'warning'
          }
        >
          {jobStatusLabels[item.status]()}
        </ListStatus>
      ),
    },
    {
      title: m.keylo_transfer_created(),
      render: (item) => <span className="tabular-nums">{formatDateTime(item.created_at)}</span>,
    },
  ]
}

function JobSummary({ job }: { job: Job }) {
  return (
    <dl className="grid min-w-0 gap-2 text-sm wrap-anywhere">
      <div>
        <dt className="font-medium">{m.business_code()}</dt>
        <dd>{job.dictionary_code}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.keylo_transfer_kind()}</dt>
        <dd>{jobKindLabel(job.kind)}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.business_status()}</dt>
        <dd role="status">{jobStatusLabels[job.status]()}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.keylo_transfer_attempts()}</dt>
        <dd>{job.attempt_count}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.keylo_transfer_created()}</dt>
        <dd>{formatDateTime(job.created_at)}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.keylo_transfer_updated()}</dt>
        <dd>{formatDateTime(job.updated_at)}</dd>
      </div>
      {job.error_code && (
        <div>
          <dt className="font-medium">{m.business_status()}</dt>
          <dd>{jobErrorLabels[job.error_code]()}</dd>
        </div>
      )}
      {job.applied_version !== undefined && (
        <div>
          <dt className="font-medium">{m.keylo_transfer_version()}</dt>
          <dd>{job.applied_version}</dd>
        </div>
      )}
    </dl>
  )
}

function useJobPolling(
  activeList: boolean | undefined,
  activeDetail: boolean,
  refetchList: () => Promise<unknown>,
  refetchDetail: () => Promise<unknown>,
) {
  useEffect(() => {
    if (!activeList && !activeDetail) {
      return
    }
    const timer = window.setInterval(() => {
      if (activeList) {
        void refetchList()
      }
      if (activeDetail) {
        void refetchDetail()
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [activeList, activeDetail, refetchList, refetchDetail])
}

function JobCancelAction({
  confirm,
  blocked,
  busy,
  request,
  cancel,
}: {
  confirm: boolean
  blocked: boolean
  busy: boolean
  request: () => void
  cancel: () => void
}) {
  return confirm ? (
    <>
      <p>{m.keylo_transfer_cancel_confirm()}</p>
      <Button disabled={busy || blocked} onClick={cancel}>
        {m.business_confirm()}
      </Button>
    </>
  ) : (
    <Button variant="outline" disabled={blocked} onClick={request}>
      {m.keylo_transfer_cancel()}
    </Button>
  )
}

function OrganizationJobs({ scope, org }: { scope: BusinessScope; org: string }) {
  const access = useTransferAccess(scope)
  const writer = useBusinessWrite(scope, 'jobs')
  const download = useTransferDownload()
  const [id, setId] = useState<string>()
  const [confirm, setConfirm] = useState(false)
  const list = useBusinessList(scope, 'jobs', (page, signal) =>
    keyloClient.listOrganizationJobs(org, { page, page_size: 20 }, signal),
  )
  const detail = useBusinessDetail(scope, 'jobs', id, (jobId, signal) =>
    keyloClient.getOrganizationJob(org, jobId, signal),
  )
  const activeList = list.query.data?.items.some(
    (job) => job.status === 'queued' || job.status === 'running',
  )
  const activeDetail = detail.data?.status === 'queued' || detail.data?.status === 'running'
  useJobPolling(activeList, activeDetail, list.query.refetch, detail.refetch)

  const job = detail.data
  const canManage =
    job &&
    access.can(
      job.kind === 'dictionary_csv_export'
        ? 'organization.dictionaries.export'
        : 'organization.dictionaries.import',
    )
  const canDownload =
    job?.kind === 'dictionary_csv_export' && job.status === 'succeeded' && access.exportAllowed
  function close() {
    if (writer.feedback.busy) {
      return
    }
    setId(undefined)
    setConfirm(false)
    download.feedback.clear()
  }
  function cancel() {
    if (!job || job.status !== 'queued' || !canManage || !confirm) {
      return
    }
    writer.submit((operationId) => keyloClient.cancelOrganizationJob(org, job.id, operationId), {
      onSuccess: () => {
        setConfirm(false)
        void detail.refetch()
      },
      onVerification: () => setConfirm(false),
      onConflict: async () => {
        setConfirm(false)
        await detail.refetch()
      },
    })
  }
  return (
    <BusinessPage
      title={m.keylo_transfer_jobs()}
      description={m.keylo_transfer_jobs_intro()}
      actions={
        <Button
          variant="outline"
          disabled={list.query.isFetching}
          onClick={() => void list.query.refetch()}
        >
          {m.keylo_transfer_refresh()}
        </Button>
      }
    >
      {!id && <BusinessWriteNotice writer={writer} />}
      <BusinessTable
        list={list}
        columns={jobColumns()}
        actions={(item) => (
          <BusinessDetailButton
            onClick={() => {
              setId(item.id)
              setConfirm(false)
            }}
          />
        )}
      />
      <BusinessDialog open={Boolean(id)} onClose={close} title={m.keylo_transfer_jobs()}>
        <BusinessWriteNotice writer={writer} />
        {detail.isPending && <p role="status">{m.keylo_loading()}</p>}
        <ErrorNotice error={detail.error} />
        {job && (
          <>
            <JobSummary job={job} />
            {canDownload && (
              <Button
                variant="outline"
                disabled={download.feedback.busy}
                onClick={() =>
                  download.download((signal) =>
                    keyloClient.downloadOrganizationJobResult(org, job.id, signal),
                  )
                }
              >
                {m.keylo_transfer_result()}
              </Button>
            )}
            {canManage && job.status === 'queued' && (
              <JobCancelAction
                confirm={confirm}
                blocked={writer.blocked}
                busy={writer.feedback.busy}
                request={() => setConfirm(true)}
                cancel={cancel}
              />
            )}
          </>
        )}
        <ErrorNotice error={download.feedback.error} seconds={download.feedback.seconds} />
      </BusinessDialog>
    </BusinessPage>
  )
}
