import { expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const etag = `"${'a'.repeat(64)}"`
const operation = '0195b4e2-0000-7000-8000-000000000001'
const bootstrap = {
  installation: 'ready',
  mode: 'standalone-admin',
  site_name: 'Keylo',
  public_url: null,
  mfa_setup_available: true,
  mfa_setup_required: false,
  modules: [],
  login_methods: ['password'],
  api_version: '1',
  csrf_token: 'csrf',
}

it.each(['platform', 'organization'] as const)(
  '%s 删除校验路径、版本、请求头和响应',
  async (scope) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockResolvedValueOnce(Response.json({ code: 'ticket_type', deleted: true }))
      .mockResolvedValueOnce(Response.json({ code: 'other', deleted: true }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    const remove = (code: string, version: string) =>
      scope === 'platform'
        ? client.deletePlatformDictionary(code, version, operation, 'proof')
        : client.deleteOrganizationDictionary('org', code, version, operation, 'proof')
    await expect(remove('ticket_type', 'W/"bad"')).rejects.toMatchObject({ code: 'invalid_etag' })
    await expect(remove('ticket_type', '')).rejects.toMatchObject({ code: 'invalid_etag' })
    await expect(remove('../bad', etag)).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(remove('ticket_type', etag)).resolves.toEqual({
      code: 'ticket_type',
      deleted: true,
    })
    const [url, init] = fetcher.mock.calls[1]!
    expect(url).toBe(
      scope === 'platform'
        ? '/api/v1/platform/dictionaries/ticket_type'
        : '/api/v1/organizations/org/dictionaries/ticket_type',
    )
    expect(init?.method).toBe('DELETE')
    expect(init?.body).toBeUndefined()
    const headers = new Headers(init?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
    expect(headers.get('X-CSRF-Token')).toBe('csrf')
    await expect(remove('ticket_type', etag)).rejects.toMatchObject({ code: 'invalid_response' })
  },
)
