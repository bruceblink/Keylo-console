import { z } from 'zod'

export type OidcStep =
  | {
      step: 'login'
      client_name: string
      scope: string
      console_reauthentication_required?: true
    }
  | { step: 'consent'; client_name: string; scope: string; console_csrf_token: string }

function stepValue(value: unknown): OidcStep {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('invalid')
  }
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).some(
      (key) =>
        ![
          'step',
          'client_name',
          'scope',
          'console_csrf_token',
          'console_reauthentication_required',
        ].includes(key),
    ) ||
    (data.step !== 'login' && data.step !== 'consent') ||
    typeof data.client_name !== 'string' ||
    !data.client_name ||
    typeof data.scope !== 'string'
  ) {
    throw new Error('invalid')
  }
  if (data.step === 'consent') {
    if (
      typeof data.console_csrf_token !== 'string' ||
      !data.console_csrf_token ||
      data.console_reauthentication_required !== undefined
    ) {
      throw new Error('invalid')
    }
    return {
      step: 'consent',
      client_name: data.client_name,
      scope: data.scope,
      console_csrf_token: data.console_csrf_token,
    }
  }
  if (
    data.console_csrf_token !== undefined ||
    (data.console_reauthentication_required !== undefined &&
      data.console_reauthentication_required !== true)
  ) {
    throw new Error('invalid')
  }
  return {
    step: 'login',
    client_name: data.client_name,
    scope: data.scope,
    ...(data.console_reauthentication_required ? { console_reauthentication_required: true } : {}),
  }
}

const options = {
  credentials: 'same-origin',
  mode: 'same-origin',
  cache: 'no-store',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
} as const

export class PublicRequestError extends Error {
  constructor(readonly status: number) {
    super('Public request failed')
  }
}

async function checked(response: Response) {
  if (response.status !== 200) {
    throw new PublicRequestError(response.status)
  }
  if (
    response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  ) {
    throw new PublicRequestError(0)
  }
  return response
}

export async function readOidc(fields: [string, string][], signal?: AbortSignal) {
  const query = new URLSearchParams(fields)
  const response = await checked(
    await fetch(`/v1/oidc/authorize?${query}`, {
      ...options,
      method: 'GET',
      headers: { Accept: 'application/json', 'X-Keylo-Oidc-Console': '1' },
      signal,
    }),
  )
  return stepValue(await response.json())
}

type AccountPath =
  | '/v1/auth/password-reset/request'
  | '/v1/auth/password-reset/confirm'
  | '/v1/auth/email-verification/confirm'

/** 确认邮箱时从同源引导接口取得与当前浏览器匹配的防伪令牌。 */
async function verificationCsrf() {
  const response = await checked(
    await fetch('/api/v1/bootstrap', {
      ...options,
      method: 'GET',
      headers: { Accept: 'application/json' },
    }),
  )
  const parsed = z.object({ csrf_token: z.string().min(1) }).safeParse(await response.json())
  if (!parsed.success) {
    throw new PublicRequestError(0)
  }
  return parsed.data.csrf_token
}

export async function accountRequest(path: AccountPath, body: Record<string, string>) {
  const csrf = path === '/v1/auth/email-verification/confirm' ? await verificationCsrf() : undefined
  const response = await checked(
    await fetch(path, {
      ...options,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: JSON.stringify(body),
    }),
  )
  const result: unknown = await response.json()
  if (
    typeof result !== 'object' ||
    result === null ||
    !('success' in result) ||
    result.success !== true ||
    !('data' in result) ||
    typeof result.data !== 'object' ||
    result.data === null
  ) {
    throw new PublicRequestError(0)
  }
  const data = result.data as Record<string, unknown>
  const valid =
    path === '/v1/auth/password-reset/request'
      ? data.status === 'accepted'
      : path === '/v1/auth/password-reset/confirm'
        ? data.password_reset === true && typeof data.password_change_required === 'boolean'
        : data.email_verified === true
  if (!valid) {
    throw new PublicRequestError(0)
  }
}
