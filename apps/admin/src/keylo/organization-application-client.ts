import {
  inputValue,
  localError,
  organizationPath,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import {
  applicationCreateSchema,
  applicationDetailSchema,
  applicationStatusUpdateSchema,
  applicationUpdateSchema,
  type ApplicationCreate,
  type ApplicationIntent,
  type ApplicationUpdate,
} from './organization-application-contracts'
import { PlatformDirectoryClient } from './platform-directory-client'

function applicationPath(org: string, id?: string) {
  if (/[\p{Cc}]/u.test(org) || (id !== undefined && /[\p{Cc}]/u.test(id))) {
    throw localError('invalid_path')
  }
  return `${organizationPath(org)}/applications${id === undefined ? '' : `/${segment(id)}`}`
}

/** 应用详情和写入结果须包含强版本。更新响应须与提交目标一致。 */
export abstract class OrganizationApplicationClient extends PlatformDirectoryClient {
  async getOrganizationApplication(org: string, id: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      applicationPath(org, id),
      applicationDetailSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    requireValue(data.id === id)
    return { data, etag: strongEtag(headers) }
  }

  async createOrganizationApplication(
    org: string,
    input: ApplicationCreate,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(applicationCreateSchema, input)
    const { data, headers } = await this.request(
      applicationPath(org),
      applicationDetailSchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    requireValue(
      data.slug === body.slug &&
        data.name === body.name &&
        data.kind === body.kind &&
        data.description === (body.description ?? null) &&
        data.contact_email === (body.contact_email ?? null) &&
        data.api_base_url === (body.api_base_url ?? null) &&
        data.status === 'active',
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationApplication(
    org: string,
    id: string,
    input: ApplicationUpdate,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(applicationUpdateSchema, input)
    const { data, headers } = await this.request(
      applicationPath(org, id),
      applicationDetailSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(
      data.id === id &&
        data.name === body.name &&
        data.kind === body.kind &&
        data.description === body.description &&
        data.contact_email === body.contact_email &&
        data.api_base_url === body.api_base_url &&
        data.status !== 'archived',
    )
    return { data, etag: strongEtag(headers) }
  }

  async replaceOrganizationApplicationStatus(
    org: string,
    id: string,
    status: ApplicationIntent,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(applicationStatusUpdateSchema, { status })
    const { data, headers } = await this.request(
      `${applicationPath(org, id)}/status`,
      applicationDetailSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(data.id === id && data.status === status)
    return { data, etag: strongEtag(headers) }
  }
}
