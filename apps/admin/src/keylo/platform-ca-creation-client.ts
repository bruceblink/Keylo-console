import { inputValue, requireValue, strongEtag, writeHeaders } from './business-client-support'
import {
  createPlatformCertificateProfileSchema,
  platformCertificateProfileDetailSchema,
  type CreatePlatformCertificateProfile,
} from './platform-certificate-profile-contracts'
import { PlatformIdentitySourceCreateClient } from './platform-identity-source-create-client'
import {
  createPlatformTrustDomainSchema,
  platformTrustDomainSchema,
  type CreatePlatformTrustDomain,
} from './platform-trust-domain-contracts'

/** 创建请求没有 If-Match。返回的资源必须与提交内容一致，并带强 ETag。 */
export abstract class PlatformCaCreationClient extends PlatformIdentitySourceCreateClient {
  async createPlatformTrustDomain(
    input: CreatePlatformTrustDomain,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(createPlatformTrustDomainSchema, input)
    const { data, headers } = await this.request(
      '/platform/trust-domains',
      platformTrustDomainSchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    requireValue(data.name === body.name && data.status === 'active')
    return { data, etag: strongEtag(headers) }
  }

  async createPlatformCertificateProfile(
    input: CreatePlatformCertificateProfile,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(createPlatformCertificateProfileSchema, input)
    const { data, headers } = await this.request(
      '/platform/certificate-profiles',
      platformCertificateProfileDetailSchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    requireValue(
      data.name === body.name &&
        data.trust_domain_id === body.trust_domain_id &&
        data.version === body.version &&
        data.profile_type === body.profile_type &&
        data.status === 'draft' &&
        data.activation_available,
    )
    return { data, etag: strongEtag(headers) }
  }
}
