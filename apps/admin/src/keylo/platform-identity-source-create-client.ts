import {
  inputValue,
  localError,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import { PlatformDirectoryClient } from './platform-directory-client'
import {
  createPlatformIdentitySourceSchema,
  platformIdentitySourceDetailSchema,
  platformIdentitySourceIdSchema,
  updatePlatformIdentitySourceSchema,
  type CreatePlatformIdentitySource,
  type UpdatePlatformIdentitySource,
} from './platform-identity-source-contracts'

/** 身份源写入只接受公开字段和一次性提交的密钥。响应不包含密钥。 */
export abstract class PlatformIdentitySourceCreateClient extends PlatformDirectoryClient {
  async createPlatformIdentitySource(
    input: CreatePlatformIdentitySource,
    operation: string,
    proof?: string,
  ) {
    const body = inputValue(createPlatformIdentitySourceSchema, input)
    const { data, headers } = await this.request(
      '/platform/identity-sources',
      platformIdentitySourceDetailSchema,
      'POST',
      body,
      45000,
      [201],
      { headers: writeHeaders(operation, proof) },
    )
    if (
      data.name !== body.name ||
      data.display_name !== body.display_name ||
      data.active ||
      data.source_type !== 'oidc_upstream' ||
      !data.connection?.credential_configured ||
      data.connection.issuer !== body.issuer ||
      data.connection.client_id !== body.client_id ||
      data.connection.redirect_uri !== body.redirect_uri
    ) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async replacePlatformIdentitySource(
    id: string,
    input: UpdatePlatformIdentitySource,
    etag: string,
    operation: string,
    proof?: string,
  ) {
    if (!platformIdentitySourceIdSchema.safeParse(id).success) {
      throw localError('invalid_path')
    }
    const body = inputValue(updatePlatformIdentitySourceSchema, input)
    const { data, headers } = await this.request(
      '/platform/identity-sources/' + segment(id),
      platformIdentitySourceDetailSchema,
      'PUT',
      body,
      45000,
      [200],
      { headers: writeHeaders(operation, proof, etag) },
    )
    const next = strongEtag(headers)
    if (
      data.id !== id ||
      data.display_name !== body.display_name ||
      next === etag ||
      (body.client_secret !== undefined &&
        (data.source_type !== 'oidc_upstream' || !data.connection?.credential_configured))
    ) {
      throw localError('invalid_response')
    }
    return { data, etag: next }
  }
}
