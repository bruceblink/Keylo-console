import { type z } from 'zod'

import { dictionaryCodeSchema, parameterKeySchema } from './business-contracts'
import {
  auditParamsSchema,
  operationIdSchema,
  type ApiFailure,
  type AuditParams,
} from './contracts'

export class KeyloError extends Error {
  readonly code: string
  readonly request_id: string
  readonly issues: ApiFailure['issues']
  readonly verification_id: string | undefined

  constructor(
    readonly status: number,
    failure: ApiFailure,
    readonly retryAfter?: number,
  ) {
    super(failure.message)
    this.code = failure.code
    this.request_id = failure.request_id
    this.issues = failure.issues
    this.verification_id = failure.verification_id
  }
}

export function localError(code: string): KeyloError {
  return new KeyloError(0, { code, message: '', request_id: '' })
}

export function requireValue(condition: boolean): asserts condition {
  if (!condition) {
    throw localError('invalid_response')
  }
}

export function inputValue<T>(schema: z.ZodType<T>, value: T): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw localError('invalid_input')
  }
  return parsed.data
}

export function dictionaryPath(code: string) {
  return segment(inputValue(dictionaryCodeSchema, code))
}

export function parameterPath(key: string) {
  return segment(inputValue(parameterKeySchema, key))
}

export function checkParameterValue(key: string, value: unknown) {
  if (value === null) {
    return
  }
  const valid =
    key === 'workbench.welcome_message'
      ? typeof value === 'string'
      : key === 'workbench.announcement_limit'
        ? typeof value === 'number'
        : key === 'workbench.show_activity' && typeof value === 'boolean'
  if (!valid) {
    throw localError('invalid_input')
  }
}

export function segment(value: string): string {
  if (!value || value === '.' || value === '..' || /[/\\]/.test(value)) {
    throw localError('invalid_path')
  }
  return encodeURIComponent(value)
}

export function organizationPath(id: string) {
  return `/organizations/${segment(id)}`
}

export function queryString(params: AuditParams) {
  if (!auditParamsSchema.safeParse(params).success) {
    throw localError('invalid_input')
  }
  const query = new URLSearchParams()
  for (const key of [
    'page',
    'page_size',
    'operation_id',
    'request_id',
    'actor_id',
    'target_id',
    'action',
    'result',
    'from',
    'to',
  ] as const) {
    const value = params[key]
    if (value !== undefined) {
      query.set(key, String(value))
    }
  }
  return query.size ? `?${query}` : ''
}

export function strongEtag(headers: Headers) {
  const etag = headers.get('ETag')
  if (!etag || !/^"[0-9a-f]{64}"$/.test(etag)) {
    throw localError('invalid_response')
  }
  return etag
}

export function operationKey(id: string) {
  if (!operationIdSchema.safeParse(id).success) {
    throw localError('invalid_operation_id')
  }
  return id
}

export function writeHeaders(operationId: string, proof?: string, etag?: string) {
  if (etag !== undefined && !/^"[0-9a-f]{64}"$/.test(etag)) {
    throw localError('invalid_etag')
  }
  return {
    'Idempotency-Key': operationKey(operationId),
    ...(etag === undefined ? {} : { 'If-Match': etag }),
    ...(proof ? { 'X-Step-Up-Proof': proof } : {}),
  }
}
