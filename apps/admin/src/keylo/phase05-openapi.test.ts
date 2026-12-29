import { describe, expect, it } from 'vitest'

import { type KeyloClient } from './client'
import { dereference, example, located, request, scenario, specification } from './openapi-pairing'

const org = 'org-1'
const id = '00000000-0000-4000-8000-000000000001'
const etag = '"' + 'a'.repeat(64) + '"'
const nextEtag = '"' + 'b'.repeat(64) + '"'
const operation = '0195b4e2-0000-7000-8000-000000000001'
const proof = 'test-proof'
const page = { page: 2, page_size: 37 }
const jobExample = {
  id,
  kind: 'dictionary_csv_export',
  dictionary_code: 'ticket_type',
  status: 'succeeded',
  attempt_count: 1,
  created_at: '2026-12-27T12:00:00Z',
  updated_at: '2026-12-27T12:00:00Z',
}

async function expectAttachment(
  result: unknown,
  attachment: { filename: string; content: string },
) {
  const downloaded = result as { blob: Blob; filename: string }
  expect(downloaded.filename).toBe(attachment.filename)
  expect(await downloaded.blob.text()).toBe(attachment.content)
}

function expectJson(result: unknown, data: unknown, hasEtag: boolean) {
  expect(result).toEqual(hasEtag ? { data, etag: nextEtag } : data)
}

const calls: Record<string, (client: KeyloClient) => Promise<unknown>> = {
  getAnnouncementApprovalWorkflow: (c) => c.getAnnouncementApprovalWorkflow(org),
  replaceAnnouncementApprovalDraft: (c) =>
    c.replaceAnnouncementApprovalDraft(
      org,
      request('replaceAnnouncementApprovalDraft'),
      etag,
      operation,
      proof,
    ),
  publishAnnouncementApprovalWorkflow: (c) =>
    c.publishAnnouncementApprovalWorkflow(org, etag, operation, proof),
  deactivateAnnouncementApprovalWorkflow: (c) =>
    c.deactivateAnnouncementApprovalWorkflow(org, etag, operation, proof),
  getAnnouncementArchiveApprovalWorkflow: (c) =>
    c.getAnnouncementApprovalWorkflow(org, undefined, 'announcement-archival'),
  replaceAnnouncementArchiveApprovalDraft: (c) =>
    c.replaceAnnouncementApprovalDraft(
      org,
      request('replaceAnnouncementArchiveApprovalDraft'),
      etag,
      operation,
      proof,
      'announcement-archival',
    ),
  publishAnnouncementArchiveApprovalWorkflow: (c) =>
    c.publishAnnouncementApprovalWorkflow(org, etag, operation, proof, 'announcement-archival'),
  deactivateAnnouncementArchiveApprovalWorkflow: (c) =>
    c.deactivateAnnouncementApprovalWorkflow(org, etag, operation, proof, 'announcement-archival'),
  listOrganizationApprovals: (c) => c.listOrganizationApprovals(org, { ...page, view: 'assigned' }),
  submitOrganizationApproval: (c) =>
    c.submitOrganizationApproval(
      org,
      request('submitOrganizationApproval'),
      etag,
      operation,
      proof,
    ),
  getOrganizationApproval: (c) => c.getOrganizationApproval(org, id),
  decideOrganizationApproval: (c) =>
    c.decideOrganizationApproval(
      org,
      id,
      request('decideOrganizationApproval'),
      etag,
      operation,
      proof,
    ),
  withdrawOrganizationApproval: (c) => c.withdrawOrganizationApproval(org, id, etag, operation),
  executeOrganizationApproval: (c) =>
    c.executeOrganizationApproval(org, id, etag, operation, proof),
  listOrganizationFiles: (c) => c.listOrganizationFiles(org, page),
  createOrganizationFile: (c) =>
    c.createOrganizationFile(org, request('createOrganizationFile'), operation, proof),
  getOrganizationFile: (c) => c.getOrganizationFile(org, id),
  deleteOrganizationFile: (c) => c.deleteOrganizationFile(org, id, etag, operation, proof),
  downloadOrganizationFile: (c) => c.downloadOrganizationFile(org, id),
  getOrganizationJobCatalog: (c) => c.getOrganizationJobCatalog(org),
  listOrganizationJobs: (c) =>
    c.listOrganizationJobs(org, {
      ...page,
      q: 'ticket_type',
      status: 'failed',
      kind: 'dictionary_csv_export',
    }),
  createOrganizationJob: (c) =>
    c.createOrganizationJob(org, request('createOrganizationJob'), etag, operation, proof),
  previewOrganizationDictionaryImport: (c) =>
    c.previewOrganizationDictionaryImport(
      org,
      request('previewOrganizationDictionaryImport'),
      etag,
    ),
  getOrganizationJob: (c) => c.getOrganizationJob(org, id),
  deleteOrganizationJobResult: (c) =>
    c.deleteOrganizationJobResult(org, id, etag, operation, proof),
  cancelOrganizationJob: (c) => c.cancelOrganizationJob(org, id, operation),
  downloadOrganizationJobResult: (c) => c.downloadOrganizationJobResult(org, id),
}

describe.skipIf(!specification)('阶段 05 接口与配对规格', () => {
  it.each(Object.entries(calls))('%s 按规格发送和解析', async (name, invoke) => {
    const { path, method, operation: spec } = located(name)
    expect(spec['x-access-scope']).toBe('organization')
    const status = Number(Object.keys(spec.responses).find((code) => code.startsWith('2')))
    const response = dereference(spec.responses[String(status)]!)
    const parameters = spec.parameters?.map(dereference) ?? []
    const has = (header: string) => parameters.some((p) => p.in === 'header' && p.name === header)
    const headers =
      method === 'get'
        ? undefined
        : {
            ...(has('Idempotency-Key') ? { 'Idempotency-Key': operation } : {}),
            ...(has('If-Match') ? { 'If-Match': etag } : {}),
            ...(has('X-Step-Up-Proof') ? { 'X-Step-Up-Proof': proof } : {}),
          }
    const pathParams = Object.fromEntries(
      [...path.matchAll(/\{([^}]+)\}/g)].map((part) => [
        part[1]!,
        part[1] === 'organization_id' ? org : id,
      ]),
    )
    const query: Record<string, string> | undefined =
      name === 'listOrganizationApprovals'
        ? { page: '2', page_size: '37', view: 'assigned' }
        : name === 'listOrganizationJobs'
          ? {
              page: '2',
              page_size: '37',
              q: 'ticket_type',
              status: 'failed',
              kind: 'dictionary_csv_export',
            }
          : name === 'listOrganizationFiles'
            ? { page: '2', page_size: '37' }
            : undefined
    const attachment =
      name === 'downloadOrganizationFile'
        ? { filename: '示例.csv', content: 'a,b\n' }
        : name === 'downloadOrganizationJobResult'
          ? { filename: 'dictionary-ticket_type.csv', content: 'a,b\n' }
          : undefined
    const hasEtag = Boolean(response.headers?.ETag)
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: name,
        status,
        pathParams,
        query,
        headers,
        attachment,
        responseHeaders: hasEtag ? { ETag: nextEtag } : undefined,
        json: name === 'getOrganizationJob' ? jobExample : undefined,
      },
    ])
    await client.bootstrap()
    const result = await invoke(client)
    if (attachment) {
      await expectAttachment(result, attachment)
    } else {
      expectJson(result, name === 'getOrganizationJob' ? jobExample : example(response), hasEtag)
    }
    verifyCalls()
  })

  it('核对写入条件、权限和无复验例外', () => {
    const permissions = {
      getAnnouncementApprovalWorkflow: 'organization.approvals.manage',
      replaceAnnouncementApprovalDraft: 'organization.approvals.manage',
      publishAnnouncementApprovalWorkflow: 'organization.approvals.manage',
      deactivateAnnouncementApprovalWorkflow: 'organization.approvals.manage',
      getAnnouncementArchiveApprovalWorkflow: 'organization.approvals.manage',
      replaceAnnouncementArchiveApprovalDraft: 'organization.approvals.manage',
      publishAnnouncementArchiveApprovalWorkflow: 'organization.approvals.manage',
      deactivateAnnouncementArchiveApprovalWorkflow: 'organization.approvals.manage',
      listOrganizationApprovals: 'organization.announcements.read',
      submitOrganizationApproval: 'organization.announcements.publish',
      getOrganizationApproval: 'organization.announcements.read',
      decideOrganizationApproval: 'organization.approvals.review',
      withdrawOrganizationApproval: 'organization.announcements.read',
      executeOrganizationApproval: 'organization.announcements.publish',
      listOrganizationFiles: 'organization.files.read',
      createOrganizationFile: 'organization.files.write',
      getOrganizationFile: 'organization.files.read',
      deleteOrganizationFile: 'organization.files.delete',
      downloadOrganizationFile: 'organization.files.download',
      previewOrganizationDictionaryImport: 'organization.dictionaries.import',
      downloadOrganizationJobResult: 'organization.dictionaries.export',
      deleteOrganizationJobResult: 'organization.dictionary_job_results.delete',
    }
    for (const [name, permission] of Object.entries(permissions)) {
      const { operation } = located(name)
      expect(operation['x-access-scope']).toBe('organization')
      expect(operation['x-required-permission']).toBe(permission)
    }
    for (const name of [
      'withdrawOrganizationApproval',
      'cancelOrganizationJob',
      'previewOrganizationDictionaryImport',
    ]) {
      const parameters = located(name).operation.parameters?.map(dereference) ?? []
      expect(parameters.some((p) => p.name === 'X-Step-Up-Proof')).toBe(false)
    }
    expect(
      located('createOrganizationJob')
        .operation.parameters?.map(dereference)
        .some((p) => p.name === 'If-Match' && p.required),
    ).toBe(true)
    expect(located('listOrganizationApprovals').operation).toMatchObject({
      'x-required-permissions-by-view': {
        requested: ['organization.announcements.read'],
        assigned: ['organization.announcements.read', 'organization.approvals.review'],
      },
    })
  })
})
