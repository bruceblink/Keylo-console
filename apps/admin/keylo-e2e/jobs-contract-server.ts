import { type Request } from '@playwright/test'

import { failure, type Reply } from './contract-server'
import { etag, OrgContractServer, orgPath } from './org-contract-server'

type JobKind = 'dictionary_csv_export' | 'dictionary_csv_import'
type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
type Job = {
  id: string
  kind: JobKind
  dictionary_code: string
  status: JobStatus
  attempt_count: number
  created_at: string
  updated_at: string
  error_code?: 'source_changed'
  file_id?: string
  applied_version?: number
  result_deleted_at?: string
}

const jobId = (index: number) => `00000000-0000-4000-8000-${index.toString().padStart(12, '0')}`

function makeJob(index: number, kind: JobKind, status: JobStatus, dictionaryCode: string): Job {
  return {
    id: jobId(index),
    kind,
    dictionary_code: dictionaryCode,
    status,
    attempt_count: status === 'queued' ? 0 : 1,
    created_at: `2026-12-${String(27 - Math.floor(index / 24)).padStart(2, '0')}T12:00:00Z`,
    updated_at: '2026-12-27T12:00:00Z',
    ...(status === 'failed' ? { error_code: 'source_changed' as const } : {}),
    ...(kind === 'dictionary_csv_import'
      ? {
          file_id: jobId(index + 100),
          ...(status === 'succeeded' ? { applied_version: 2 } : {}),
        }
      : {}),
  }
}

/** Fixed mock responses for the job list's filter and pagination contract. */
export class JobsContractServer extends OrgContractServer {
  failNextList = false
  failNextCatalog = false
  catalogRequests = 0
  queries: URLSearchParams[] = []
  responses: {
    query: URLSearchParams
    body: {
      items: Job[]
      pagination: { page: number; page_size: number; total: number; total_pages: number }
    }
  }[] = []
  jobs: Job[] = [
    makeJob(1, 'dictionary_csv_export', 'failed', 'ticket_type'),
    makeJob(2, 'dictionary_csv_import', 'failed', 'ticket_type'),
    makeJob(3, 'dictionary_csv_export', 'succeeded', 'ticket_type'),
    ...Array.from({ length: 21 }, (_, index) =>
      makeJob(
        index + 4,
        index % 2 === 0 ? 'dictionary_csv_export' : 'dictionary_csv_import',
        (['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const)[index % 5]!,
        `other_${index}`,
      ),
    ),
  ]

  constructor() {
    super()
    this.modules = ['organization-management', 'resources']
    this.permissions = [
      'organization.dictionaries.read',
      'organization.dictionaries.write',
      'organization.dictionaries.export',
      'organization.dictionaries.import',
      'organization.files.read',
      'organization.files.download',
      'organization.dictionary_job_results.delete',
    ]
    this.override('GET', `${orgPath}/jobs/catalog`, () => this.catalog())
    this.override('GET', `${orgPath}/jobs`, (request) => this.listJobs(request))
    for (const job of this.jobs) {
      this.override('GET', `${orgPath}/jobs/${job.id}`, () => ({
        status: 200,
        json: job,
        headers: { ETag: etag },
      }))
      this.override('DELETE', `${orgPath}/jobs/${job.id}/result`, (request) => {
        if (!this.permissions.includes('organization.dictionary_job_results.delete')) {
          return failure(403, 'permission_denied')
        }
        if (job.kind !== 'dictionary_csv_export' || job.status !== 'succeeded') {
          return failure(404, 'not_found')
        }
        if (request.headers()['if-match'] !== etag) {
          return failure(412, 'version_conflict')
        }
        job.result_deleted_at = '2026-12-27T12:00:00Z'
        return { status: 200, json: { id: job.id, result_deleted_at: job.result_deleted_at } }
      })
    }
  }

  private catalog(): Reply {
    this.catalogRequests += 1
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    if (this.failNextCatalog) {
      this.failNextCatalog = false
      return failure(400, 'validation_failed')
    }
    const allowed = (...permissions: string[]) =>
      permissions.every((permission) => this.permissions.includes(permission))
    const read = allowed('organization.dictionaries.read')
    const data = {
      ...(allowed('organization.dictionaries.export')
        ? {
            dictionary_csv_export: {
              can_create: read,
              can_delete_result: read && allowed('organization.dictionary_job_results.delete'),
              result_retention: 'manual_cleanup',
            },
          }
        : {}),
      ...(allowed('organization.dictionaries.import')
        ? {
            dictionary_csv_import: {
              can_create:
                read &&
                allowed(
                  'organization.dictionaries.write',
                  'organization.files.read',
                  'organization.files.download',
                ),
              result_retention: 'no_export_result',
            },
          }
        : {}),
    }
    return Object.keys(data).length
      ? { status: 200, json: data }
      : failure(403, 'permission_denied')
  }

  private listJobs(request: Request): Reply {
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    const url = new URL(request.url())
    const query = url.searchParams
    this.queries.push(new URLSearchParams(query))
    if (this.failNextList) {
      this.failNextList = false
      return failure(503, 'unavailable')
    }
    const page = Number(query.get('page') ?? 1)
    const pageSize = Number(query.get('page_size') ?? 20)
    const kind = query.get('kind')
    const status = query.get('status')
    const keyword = query.get('q')?.trim().toLowerCase()
    const allowedKinds = [
      ...(this.permissions.includes('organization.dictionaries.export')
        ? ['dictionary_csv_export']
        : []),
      ...(this.permissions.includes('organization.dictionaries.import')
        ? ['dictionary_csv_import']
        : []),
    ]
    if (kind && !allowedKinds.includes(kind)) {
      return failure(403, 'permission_denied')
    }
    const filtered = this.jobs.filter(
      (job) =>
        allowedKinds.includes(job.kind) &&
        (!kind || job.kind === kind) &&
        (!status || job.status === status) &&
        (!keyword || job.dictionary_code.includes(keyword)),
    )
    const body = {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      pagination: {
        page,
        page_size: pageSize,
        total: filtered.length,
        total_pages: Math.ceil(filtered.length / pageSize),
      },
    }
    this.responses.push({ query: new URLSearchParams(query), body })
    return {
      status: 200,
      json: body,
    }
  }
}
