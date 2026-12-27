export type OidcStep = { step: 'login' | 'consent'; client_name: string; scope: string }

function stepValue(value: unknown): OidcStep {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('invalid')
  }
  const data = value as Record<string, unknown>
  if (
    Object.keys(data).some((key) => !['step', 'client_name', 'scope'].includes(key)) ||
    (data.step !== 'login' && data.step !== 'consent') ||
    typeof data.client_name !== 'string' ||
    !data.client_name ||
    typeof data.scope !== 'string'
  ) {
    throw new Error('invalid')
  }
  return { step: data.step, client_name: data.client_name, scope: data.scope }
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

export async function readOidc(fields: [string, string][], signal: AbortSignal) {
  const query = new URLSearchParams(fields)
  const response = await checked(
    await fetch(`/v1/oidc/authorize?${query}`, {
      ...options,
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    }),
  )
  return stepValue(await response.json())
}

export async function loginOidc(fields: [string, string][], username: string, password: string) {
  const form = new URLSearchParams(fields)
  form.append('username', username)
  form.append('password', password)
  const response = await checked(
    await fetch('/v1/oidc/login', {
      ...options,
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: form,
    }),
  )
  const result = stepValue(await response.json())
  if (result.step !== 'consent') {
    throw new Error('invalid')
  }
  return result
}

type AccountPath =
  | '/v1/auth/password-reset/request'
  | '/v1/auth/password-reset/confirm'
  | '/v1/auth/email-verification/confirm'

export async function accountRequest(path: AccountPath, body: Record<string, string>) {
  const response = await checked(
    await fetch(path, {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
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
        ? data.password_reset === true && data.password_change_required === true
        : data.email_verified === true
  if (!valid) {
    throw new PublicRequestError(0)
  }
}
