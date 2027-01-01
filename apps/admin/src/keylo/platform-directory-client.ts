import {
  inputValue,
  localError,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import { type PlatformDirectoryParams, platformDirectoryParamsSchema } from './contracts'
import { InboxClient } from './inbox-client'
import {
  platformAccountIdSchema,
  platformAccountPageSchema,
  platformAccountParamsSchema,
  platformAccountSchema,
  platformAccountStatusUpdateSchema,
  type PlatformAccountPage,
  type PlatformAccountParams,
  type PlatformAccountStatusUpdate,
} from './platform-account-contracts'
import {
  platformCertificateIdSchema,
  platformCertificatePageSchema,
  platformCertificateParamsSchema,
  platformCertificateRevocationSchema,
  platformCertificateSchema,
  type PlatformCertificateParams,
  type PlatformCertificateRevocation,
} from './platform-certificate-contracts'
import {
  platformCertificateProfileDetailSchema,
  platformCertificateProfileIdSchema,
  platformCertificateProfilePageSchema,
  platformCertificateProfileParamsSchema,
  platformCertificateProfileStatusUpdateSchema,
  type PlatformCertificateProfileParams,
  type PlatformCertificateProfileStatusUpdate,
} from './platform-certificate-profile-contracts'
import {
  platformCertificateRenewalAlertPageSchema,
  platformCertificateRenewalAlertParamsSchema,
  platformCertificateRenewalRecoveryInputSchema,
  platformCertificateRenewalRecoveryQueuedSchema,
  platformCertificateRenewalRecoverySchema,
  type PlatformCertificateRenewalAlertParams,
} from './platform-certificate-renewal-alert-contracts'
import {
  platformIdentitySourceDetailSchema,
  platformIdentitySourceIdSchema,
  platformIdentitySourcePageSchema,
  platformIdentitySourceSchema,
  platformIdentitySourceStatusSchema,
  type PlatformIdentitySourceStatus,
} from './platform-identity-source-contracts'
import {
  platformTrustDomainIdSchema,
  platformTrustDomainPageSchema,
  platformTrustDomainParamsSchema,
  platformTrustDomainSchema,
  platformTrustDomainStatusUpdateSchema,
  type PlatformTrustDomainParams,
  type PlatformTrustDomainStatusUpdate,
} from './platform-trust-domain-contracts'
import {
  platformWorkloadIdentityIdSchema,
  platformWorkloadIdentityPageSchema,
  platformWorkloadIdentityParamsSchema,
  platformWorkloadIdentitySchema,
  platformWorkloadIdentityStatusUpdateSchema,
  type PlatformWorkloadIdentityParams,
  type PlatformWorkloadIdentityStatusUpdate,
} from './platform-workload-identity-contracts'

function directoryQuery(params: {
  page?: number
  page_size?: number
  q?: string
  status?: string
}) {
  const query = new URLSearchParams()
  for (const key of ['page', 'page_size', 'q', 'status'] as const) {
    if (params[key] !== undefined) {
      query.set(key, String(params[key]))
    }
  }
  return query.size ? '?' + query : ''
}

/** 平台目录使用独立权限，所有请求由统一客户端发送。 */
export abstract class PlatformDirectoryClient extends InboxClient {
  async listPlatformTrustDomains(params: PlatformTrustDomainParams, signal?: AbortSignal) {
    const selected = inputValue(platformTrustDomainParamsSchema, params)
    const { data } = await this.request(
      '/platform/trust-domains' + directoryQuery(selected),
      platformTrustDomainPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformTrustDomain(id: string, signal?: AbortSignal) {
    if (!platformTrustDomainIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/trust-domains/' + segment(id),
      platformTrustDomainSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== id) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async disablePlatformTrustDomain(
    id: string,
    input: PlatformTrustDomainStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformTrustDomainIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformTrustDomainStatusUpdateSchema, input)
    const { data, headers } = await this.request(
      '/platform/trust-domains/' + segment(id) + '/status',
      platformTrustDomainSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== id || data.status !== 'disabled' || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }

  async listPlatformCertificateProfiles(
    params: PlatformCertificateProfileParams,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(platformCertificateProfileParamsSchema, params)
    const { data } = await this.request(
      '/platform/certificate-profiles' + directoryQuery(selected),
      platformCertificateProfilePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformCertificateProfile(id: string, signal?: AbortSignal) {
    if (!platformCertificateProfileIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/certificate-profiles/' + segment(id),
      platformCertificateProfileDetailSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== id) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async activatePlatformCertificateProfile(
    id: string,
    input: PlatformCertificateProfileStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformCertificateProfileIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformCertificateProfileStatusUpdateSchema, input)
    const { data, headers } = await this.request(
      '/platform/certificate-profiles/' + segment(id) + '/status',
      platformCertificateProfileDetailSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== id || data.status !== 'active' || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }

  async listPlatformCertificates(params: PlatformCertificateParams, signal?: AbortSignal) {
    const selected = inputValue(platformCertificateParamsSchema, params)
    const { data } = await this.request(
      '/platform/certificates' + directoryQuery(selected),
      platformCertificatePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async listPlatformCertificateRenewalAlerts(
    params: PlatformCertificateRenewalAlertParams,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(platformCertificateRenewalAlertParamsSchema, params)
    const query = new URLSearchParams()
    for (const key of ['page', 'page_size', 'within_days', 'severity'] as const) {
      if (selected[key] !== undefined) {
        query.set(key, String(selected[key]))
      }
    }
    const { data } = await this.request(
      '/platform/certificate-renewal-alerts' + (query.size ? `?${query}` : ''),
      platformCertificateRenewalAlertPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformCertificate(certificateId: string, signal?: AbortSignal) {
    if (!platformCertificateIdSchema.safeParse(certificateId).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/certificates/' + segment(certificateId),
      platformCertificateSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== certificateId) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async getPlatformCertificateRenewalRecovery(certificateId: string, signal?: AbortSignal) {
    if (!platformCertificateIdSchema.safeParse(certificateId).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/certificates/' + segment(certificateId) + '/renewal-recovery',
      platformCertificateRenewalRecoverySchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.certificate_id !== certificateId) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async queuePlatformCertificateRenewalRecovery(
    certificateId: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformCertificateIdSchema.safeParse(certificateId).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformCertificateRenewalRecoveryInputSchema, {})
    const { data } = await this.request(
      '/platform/certificates/' + segment(certificateId) + '/renewal-recovery',
      platformCertificateRenewalRecoveryQueuedSchema,
      'POST',
      body,
      45000,
      [202],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    if (data.certificate_id !== certificateId) {
      throw localError('invalid_response')
    }
    return data
  }

  async revokePlatformCertificate(
    certificateId: string,
    input: PlatformCertificateRevocation,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformCertificateIdSchema.safeParse(certificateId).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformCertificateRevocationSchema, input)
    const { data, headers } = await this.request(
      '/platform/certificates/' + segment(certificateId) + '/revocation',
      platformCertificateSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== certificateId || data.status !== 'revoked' || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }

  async listPlatformIdentitySources(params: PlatformDirectoryParams, signal?: AbortSignal) {
    const { page, page_size, q, status } = inputValue(platformDirectoryParamsSchema, params)
    const query = new URLSearchParams({ page: String(page), page_size: String(page_size) })
    if (q) {
      query.set('q', q)
    }
    if (status) {
      query.set('status', status)
    }
    const { data } = await this.request(
      '/platform/identity-sources?' + query,
      platformIdentitySourcePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformIdentitySource(sourceId: string, signal?: AbortSignal) {
    if (!platformIdentitySourceIdSchema.safeParse(sourceId).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/identity-sources/' + segment(sourceId),
      platformIdentitySourceDetailSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== sourceId) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async replacePlatformIdentitySourceStatus(
    sourceId: string,
    input: PlatformIdentitySourceStatus,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformIdentitySourceIdSchema.safeParse(sourceId).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformIdentitySourceStatusSchema, input)
    const { data, headers } = await this.request(
      '/platform/identity-sources/' + segment(sourceId) + '/status',
      platformIdentitySourceSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== sourceId || data.active !== body.active || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }

  async listPlatformAccounts(
    params: PlatformAccountParams,
    signal?: AbortSignal,
  ): Promise<PlatformAccountPage> {
    const selected = inputValue(platformAccountParamsSchema, params)
    const query = new URLSearchParams({
      page: String(selected.page),
      page_size: String(selected.page_size),
    })
    for (const key of ['q', 'status', 'user_class'] as const) {
      if (selected[key] !== undefined) {
        query.set(key, selected[key])
      }
    }
    const { data } = await this.request(
      '/platform/accounts?' + query,
      platformAccountPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformAccount(userId: string, signal?: AbortSignal) {
    if (!platformAccountIdSchema.safeParse(userId).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/accounts/' + segment(userId),
      platformAccountSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== userId) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async replacePlatformAccountStatus(
    userId: string,
    input: PlatformAccountStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformAccountIdSchema.safeParse(userId).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformAccountStatusUpdateSchema, input)
    const { data, headers } = await this.request(
      '/platform/accounts/' + segment(userId) + '/status',
      platformAccountSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== userId || data.status !== body.status || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }

  async listPlatformWorkloadIdentities(
    params: PlatformWorkloadIdentityParams,
    signal?: AbortSignal,
  ) {
    const selected = inputValue(platformWorkloadIdentityParamsSchema, params)
    const { data } = await this.request(
      '/platform/workload-identities' + directoryQuery(selected),
      platformWorkloadIdentityPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getPlatformWorkloadIdentity(id: string, signal?: AbortSignal) {
    if (!platformWorkloadIdentityIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const { data, headers } = await this.request(
      '/platform/workload-identities/' + segment(id),
      platformWorkloadIdentitySchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.id !== id) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async replacePlatformWorkloadIdentityStatus(
    id: string,
    input: PlatformWorkloadIdentityStatusUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!platformWorkloadIdentityIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(platformWorkloadIdentityStatusUpdateSchema, input)
    const { data, headers } = await this.request(
      '/platform/workload-identities/' + segment(id) + '/status',
      platformWorkloadIdentitySchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    const updatedEtag = strongEtag(headers)
    if (data.id !== id || data.status !== body.status || updatedEtag === etag) {
      throw localError('invalid_response')
    }
    return { data, etag: updatedEtag }
  }
}
