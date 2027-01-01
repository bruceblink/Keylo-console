import {
  applicationOidcRead,
  applicationOidcSecret,
  applicationOidcWrite,
  oidcClientCreate,
  oidcClientUpdate,
  type OidcCreate,
  type OidcUpdate,
} from './application-oidc-contracts'
import {
  inputValue,
  organizationPath,
  requireValue,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import { PlatformWorkloadCreateClient } from './platform-workload-create-client'

function path(org: string, application: string) {
  return `${organizationPath(org)}/applications/${segment(application)}/oidc-client`
}

/** 秘密只随创建或轮换响应返回。读取和更新接口不接受秘密字段。 */
export abstract class ApplicationOidcClient extends PlatformWorkloadCreateClient {
  async getApplicationOidc(org: string, app: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      path(org, app),
      applicationOidcRead,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.client) {
      requireValue(data.client.organization_id === org && data.client.application_id === app)
    }
    return { client: data.client, etag: strongEtag(headers) }
  }

  async createApplicationOidc(
    org: string,
    app: string,
    input: OidcCreate,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(oidcClientCreate, input)
    const { data, headers } = await this.request(
      path(org, app),
      applicationOidcSecret,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(
      data.client.organization_id === org &&
        data.client.application_id === app &&
        data.client.client_id === body.client_id &&
        data.client.client_type === body.client_type &&
        (body.client_type === 'confidential' || data.client_secret === undefined),
    )
    return { ...data, etag: strongEtag(headers) }
  }

  async updateApplicationOidc(
    org: string,
    app: string,
    input: OidcUpdate,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(oidcClientUpdate, input)
    const { data, headers } = await this.request(
      path(org, app),
      applicationOidcWrite,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(
      data.client.organization_id === org &&
        data.client.application_id === app &&
        data.client.active === body.active,
    )
    return { ...data, etag: strongEtag(headers) }
  }

  async rotateApplicationOidc(
    org: string,
    app: string,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    const { data, headers } = await this.request(
      `${path(org, app)}/rotate-secret`,
      applicationOidcSecret,
      'POST',
      {},
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    requireValue(
      data.client.organization_id === org &&
        data.client.application_id === app &&
        data.client.client_type === 'confidential',
    )
    return { ...data, etag: strongEtag(headers) }
  }
}
