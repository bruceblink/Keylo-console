import { type z } from 'zod'

import {
  dictionaryPath,
  inputValue,
  localError,
  organizationPath,
  requireValue,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import {
  dictionaryDeletionSchema,
  dictionaryPageSchema,
  dictionaryQuerySchema,
  dictionarySchema,
  publishedDictionarySchema,
  type Dictionary,
  type DictionaryQuery,
} from './business-contracts'
import { Phase05Client } from './phase05-client'

function dictionaryQueryString(params: DictionaryQuery) {
  const values = inputValue(dictionaryQuerySchema, params)
  const query = new URLSearchParams()
  for (const key of ['page', 'page_size', 'q', 'enabled', 'is_public'] as const) {
    const value = values[key]
    if (value !== undefined) {
      query.set(key, String(value))
    }
  }
  return query.size ? `?${query}` : ''
}

/** 字典接口按范围校验响应编码和版本。 */
export abstract class DictionaryClient extends Phase05Client {
  private async dictionaryRead<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    return (await this.request(path, schema, 'GET', undefined, 45000, [200], { signal })).data
  }

  private async dictionaryVersioned<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    const { data, headers } = await this.request(path, schema, 'GET', undefined, 45000, [200], {
      signal,
    })
    return { data, etag: strongEtag(headers) }
  }

  private async dictionaryWrite<T>(
    path: string,
    schema: z.ZodType<T>,
    method: 'POST' | 'PUT',
    body: unknown,
    operationId: string,
    proof?: string,
    etag?: string,
  ) {
    const { data, headers } = await this.request(
      path,
      schema,
      method,
      body,
      45000,
      [method === 'POST' ? 201 : 200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    return { data, etag: strongEtag(headers) }
  }

  private async deleteDictionary(
    path: string,
    code: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!etag) {
      throw localError('invalid_etag')
    }
    const { data } = await this.request(
      path,
      dictionaryDeletionSchema,
      'DELETE',
      undefined,
      45000,
      [200],
      { headers: writeHeaders(operationId, proof, etag) },
    )
    requireValue(data.code === code)
    return data
  }

  async deletePlatformDictionary(code: string, etag: string, operationId: string, proof?: string) {
    return this.deleteDictionary(
      `/platform/dictionaries/${dictionaryPath(code)}`,
      code,
      etag,
      operationId,
      proof,
    )
  }

  async deleteOrganizationDictionary(
    org: string,
    code: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    return this.deleteDictionary(
      `${organizationPath(org)}/dictionaries/${dictionaryPath(code)}`,
      code,
      etag,
      operationId,
      proof,
    )
  }

  async listPlatformDictionaries(params: DictionaryQuery, signal?: AbortSignal) {
    return this.dictionaryRead(
      `/platform/dictionaries${dictionaryQueryString(params)}`,
      dictionaryPageSchema,
      signal,
    )
  }

  async listOrganizationDictionaries(org: string, params: DictionaryQuery, signal?: AbortSignal) {
    return this.dictionaryRead(
      `${organizationPath(org)}/dictionaries${dictionaryQueryString(params)}`,
      dictionaryPageSchema,
      signal,
    )
  }

  async getPlatformDictionary(code: string, signal?: AbortSignal) {
    const result = await this.dictionaryVersioned(
      `/platform/dictionaries/${dictionaryPath(code)}`,
      dictionarySchema,
      signal,
    )
    requireValue(result.data.code === code)
    return result
  }

  async getOrganizationDictionary(org: string, code: string, signal?: AbortSignal) {
    const result = await this.dictionaryVersioned(
      `${organizationPath(org)}/dictionaries/${dictionaryPath(code)}`,
      dictionarySchema,
      signal,
    )
    requireValue(result.data.code === code)
    return result
  }

  async getPublicDictionary(code: string, signal?: AbortSignal) {
    const data = await this.dictionaryRead(
      `/public/dictionaries/${dictionaryPath(code)}`,
      publishedDictionarySchema,
      signal,
    )
    requireValue(data.code === code)
    return data
  }

  async getPublishedOrganizationDictionary(org: string, code: string, signal?: AbortSignal) {
    const data = await this.dictionaryRead(
      `${organizationPath(org)}/published-dictionaries/${dictionaryPath(code)}`,
      publishedDictionarySchema,
      signal,
    )
    requireValue(data.code === code)
    return data
  }

  async createPlatformDictionary(input: Dictionary, operationId: string, proof?: string) {
    const body = inputValue(dictionarySchema, input)
    const result = await this.dictionaryWrite(
      '/platform/dictionaries',
      dictionarySchema,
      'POST',
      body,
      operationId,
      proof,
    )
    requireValue(result.data.code === body.code)
    return result
  }

  async createOrganizationDictionary(
    org: string,
    input: Dictionary,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(dictionarySchema, input)
    const result = await this.dictionaryWrite(
      `${organizationPath(org)}/dictionaries`,
      dictionarySchema,
      'POST',
      body,
      operationId,
      proof,
    )
    requireValue(result.data.code === body.code)
    return result
  }

  async replacePlatformDictionary(
    code: string,
    input: Dictionary,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(dictionarySchema, input)
    if (body.code !== code) {
      throw localError('invalid_input')
    }
    const result = await this.dictionaryWrite(
      `/platform/dictionaries/${dictionaryPath(code)}`,
      dictionarySchema,
      'PUT',
      body,
      operationId,
      proof,
      etag,
    )
    requireValue(result.data.code === code)
    return result
  }

  async replaceOrganizationDictionary(
    org: string,
    code: string,
    input: Dictionary,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(dictionarySchema, input)
    if (body.code !== code) {
      throw localError('invalid_input')
    }
    const result = await this.dictionaryWrite(
      `${organizationPath(org)}/dictionaries/${dictionaryPath(code)}`,
      dictionarySchema,
      'PUT',
      body,
      operationId,
      proof,
      etag,
    )
    requireValue(result.data.code === code)
    return result
  }
}
