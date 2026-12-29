import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { DictionaryJobCatalog } from './dictionary-job-catalog'
import { JobResultDeleteAction, useJobResultDeletion } from './dictionary-job-deletion'
import { ErrorNotice } from './feedback'
import { ListStatus } from './list-panel'
import {
  organizationJobKindSchema,
  organizationJobQuerySchema,
  organizationJobStatusSchema,
  type OrganizationJobQuery,
} from './phase05-contracts'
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

type Job = Awaited<ReturnType<typeof keyloClient.getOrganizationJob>>['data']
type JobFilters = Pick<OrganizationJobQuery, 'kind' | 'status' | 'q'>

const selectClass =
  'border-input bg-background focus-visible:ring-ring h-9 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none'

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

function DictionaryJobFilters({
  filters,
  importAllowed,
  exportAllowed,
  onChange,
}: {
  filters: JobFilters
  importAllowed: boolean
  exportAllowed: boolean
  onChange: (filters: JobFilters) => void
}) {
  const [search, setSearch] = useState(filters.q ?? '')
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      aria-label={m.keylo_transfer_search()}
      onSubmit={(event) => {
        event.preventDefault()
        const q = search.trim()
        if (q && !organizationJobQuerySchema.shape.q.safeParse(q).success) {
          setInvalid(true)
          return
        }
        setInvalid(false)
        onChange({ ...filters, q: q || undefined })
      }}
      className="border-border flex flex-wrap items-end gap-3 border-b px-4 py-3"
    >
      <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
        <label htmlFor="dictionary-job-search" className="text-sm font-medium">
          {m.keylo_transfer_search()}
        </label>
        <Input
          id="dictionary-job-search"
          value={search}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'dictionary-job-search-error' : undefined}
          onChange={(event) => setSearch(event.target.value)}
        />
        {invalid && (
          <p id="dictionary-job-search-error" role="alert" className="text-destructive text-xs">
            {m.keylo_transfer_search_hint()}
          </p>
        )}
      </div>
      <Button type="submit" variant="outline">
        {m.keylo_transfer_search()}
      </Button>
      <label className="grid gap-1.5 text-sm font-medium">
        {m.keylo_transfer_status()}
        <select
          className={selectClass}
          value={filters.status ?? ''}
          onChange={(event) => {
            const value = organizationJobStatusSchema.safeParse(event.target.value)
            onChange({ ...filters, status: value.success ? value.data : undefined })
          }}
        >
          <option value="">{m.keylo_transfer_all()}</option>
          <option value="queued">{m.keylo_transfer_queued()}</option>
          <option value="running">{m.keylo_transfer_running()}</option>
          <option value="succeeded">{m.keylo_transfer_succeeded()}</option>
          <option value="failed">{m.keylo_transfer_failed()}</option>
          <option value="cancelled">{m.keylo_transfer_cancelled()}</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        {m.keylo_transfer_kind()}
        <select
          className={selectClass}
          value={filters.kind ?? ''}
          onChange={(event) => {
            const value = organizationJobKindSchema.safeParse(event.target.value)
            onChange({ ...filters, kind: value.success ? value.data : undefined })
          }}
        >
          <option value="">{m.keylo_transfer_all()}</option>
          {exportAllowed && (
            <option value="dictionary_csv_export">{m.keylo_transfer_export()}</option>
          )}
          {importAllowed && (
            <option value="dictionary_csv_import">{m.keylo_transfer_import()}</option>
          )}
        </select>
      </label>
      {(filters.q !== undefined || filters.status !== undefined || filters.kind !== undefined) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setSearch('')
            setInvalid(false)
            onChange({})
          }}
        >
          {m.keylo_transfer_filter_reset()}
        </Button>
      )}
    </form>
  )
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
  const [filters, setFilters] = useState<JobFilters>({})
  const list = useBusinessList(
    scope,
    'jobs',
    (page, signal) =>
      keyloClient.listOrganizationJobs(org, { ...filters, page, page_size: 20 }, signal),
    [filters],
  )
  const detail = useBusinessDetail(scope, 'jobs', id, (jobId, signal) =>
    keyloClient.getOrganizationJob(org, jobId, signal),
  )
  const canDeleteResult =
    access.exportAllowed && access.can('organization.dictionary_job_results.delete')
  const deletion = useJobResultDeletion(scope, org, detail, canDeleteResult)
  const activeList = list.query.data?.items.some(
    (job) => job.status === 'queued' || job.status === 'running',
  )
  const activeDetail =
    detail.data?.data.status === 'queued' || detail.data?.data.status === 'running'
  useJobPolling(activeList, activeDetail, list.query.refetch, detail.refetch)

  const job = detail.data?.data
  const canManage =
    job &&
    access.can(
      job.kind === 'dictionary_csv_export'
        ? 'organization.dictionaries.export'
        : 'organization.dictionaries.import',
    )
  const canDownload =
    job?.kind === 'dictionary_csv_export' &&
    job.status === 'succeeded' &&
    !job.result_deleted_at &&
    access.exportAllowed
  function close() {
    if (writer.feedback.busy || deletion.writer.feedback.busy) {
      return
    }
    setId(undefined)
    setConfirm(false)
    deletion.reset()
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
        <>
          <DictionaryJobCatalog scope={scope} org={org} />
          <Button
            variant="outline"
            disabled={list.query.isFetching}
            onClick={() => void list.query.refetch()}
          >
            {m.keylo_transfer_refresh()}
          </Button>
        </>
      }
    >
      {!id && <BusinessWriteNotice writer={writer} />}
      {!id && <BusinessWriteNotice writer={deletion.writer} />}
      <DictionaryJobFilters
        filters={filters}
        importAllowed={access.can('organization.dictionaries.import')}
        exportAllowed={access.can('organization.dictionaries.export')}
        onChange={(next) => {
          setFilters(next)
          list.setPage(1)
        }}
      />
      <BusinessTable
        list={list}
        columns={jobColumns()}
        actions={(item) => (
          <BusinessDetailButton
            onClick={() => {
              setId(item.id)
              setConfirm(false)
              deletion.reset()
            }}
          />
        )}
      />
      <BusinessDialog
        open={Boolean(id) && !deletion.writer.verifying}
        onClose={close}
        title={m.keylo_transfer_jobs()}
      >
        <BusinessWriteNotice writer={writer} />
        <BusinessWriteNotice writer={deletion.writer} />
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
            <JobResultDeleteAction
              deletion={deletion}
              allowed={canDeleteResult}
              deletedAt={job.result_deleted_at}
            />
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
