import { inputValue, requireValue, strongEtag, writeHeaders } from './business-client-support'
import { directoryPageSchema } from './directory-query'
import { PlatformCaCreationClient } from './platform-ca-creation-client'
import {
  createPlatformWorkloadIdentitySchema,
  platformWorkloadCandidatePageSchema,
  type CreatePlatformWorkloadIdentity,
  type PlatformWorkloadCandidateParams,
} from './platform-workload-create-contracts'
import { platformWorkloadIdentitySchema } from './platform-workload-identity-contracts'

export abstract class PlatformWorkloadCreateClient extends PlatformCaCreationClient {
  async listPlatformWorkloadIdentityCandidates(
    params: PlatformWorkloadCandidateParams,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(directoryPageSchema, params)
    const query = new URLSearchParams()
    for (const key of ['page', 'page_size', 'q'] as const) {
      if (selected[key] !== undefined) {
        query.set(key, String(selected[key]))
      }
    }
    const { data } = await this.request(
      '/platform/workload-identity-candidates?' + query,
      platformWorkloadCandidatePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async createPlatformWorkloadIdentity(
    input: CreatePlatformWorkloadIdentity,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(createPlatformWorkloadIdentitySchema, input)
    const { data, headers } = await this.request(
      '/platform/workload-identities',
      platformWorkloadIdentitySchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    requireValue(
      data.status === 'active' &&
        (body.principal.type === 'existing'
          ? data.principal_id === body.principal.principal_id
          : data.principal_type === 'device'),
    )
    return { data, etag: strongEtag(headers) }
  }
}
