import { describe, expect, it, vi } from 'vitest'

import { oidcClientCreate, validOidcRedirect } from './application-oidc-contracts'
import { KeyloClient } from './client'

const etag = `"${'a'.repeat(64)}"`
const operation = '4e80210a-7200-4d87-a85d-123456789abc'
const clientView = {
  id: 'client-1',
  client_id: 'portal',
  name: 'Portal',
  description: null,
  client_type: 'confidential',
  redirect_uris: ['https://portal.example/callback'],
  grant_types: ['authorization_code'],
  scopes: ['openid', 'profile'],
  active: true,
  scope_kind: 'organization',
  organization_id: 'org',
  application_id: 'app',
}
const input = {
  client_id: 'portal',
  client_type: 'confidential' as const,
  redirect_uris: ['https://portal.example/callback'],
  scopes: ['openid', 'profile'] as ('openid' | 'profile')[],
}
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
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { ETag: etag } })

describe('应用 OIDC 客户端', () => {
  it('只允许安全回调和精确回环地址，并限制范围和数量', () => {
    for (const uri of [
      'https://portal.example/callback',
      'http://127.0.0.1:8080/callback',
      'http://[::1]:8080/callback',
    ]) {
      expect(validOidcRedirect(uri)).toBe(true)
    }
    for (const uri of [
      'http://localhost/callback',
      'http://127.1/callback',
      'https://a_b.example/cb',
      'https://user@portal.example/cb',
      'https://portal.example/cb?',
      'https://portal.example/cb#x',
      'https://portal.example:0/cb',
      'https://portal.example/a b',
    ]) {
      expect(validOidcRedirect(uri)).toBe(false)
    }
    expect(oidcClientCreate.safeParse({ ...input, scopes: ['profile'] }).success).toBe(false)
    expect(
      oidcClientCreate.safeParse({
        ...input,
        redirect_uris: Array(11).fill(input.redirect_uris[0]),
      }).success,
    ).toBe(false)
    expect(
      oidcClientCreate.safeParse({
        ...input,
        redirect_uris: [...input.redirect_uris, ...input.redirect_uris],
      }).success,
    ).toBe(false)
  })

  it('创建和轮换仅从写入响应返回密钥，所有写入携带版本和操作证明', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(bootstrap))
      .mockResolvedValueOnce(reply({ client: null }))
      .mockResolvedValueOnce(reply({ client: clientView, client_secret: 'synthetic' }, 201))
      .mockResolvedValueOnce(reply({ client: clientView }))
      .mockResolvedValueOnce(reply({ client: clientView, client_secret: 'synthetic-rotated' }))
    const client = new KeyloClient(fetcher)
    await client.bootstrap()
    expect(await client.getApplicationOidc('org', 'app')).toEqual({ client: null, etag })
    const created = await client.createApplicationOidc(
      'org',
      'app',
      input,
      etag,
      operation,
      'proof',
    )
    expect(Boolean(created.client_secret)).toBe(true)
    await client.updateApplicationOidc(
      'org',
      'app',
      { redirect_uris: input.redirect_uris, scopes: input.scopes, active: true },
      etag,
      operation,
      'proof',
    )
    const rotated = await client.rotateApplicationOidc('org', 'app', etag, operation, 'proof')
    expect(Boolean(rotated.client_secret)).toBe(true)
    for (const [index, method, suffix] of [
      [2, 'POST', ''],
      [3, 'PUT', ''],
      [4, 'POST', '/rotate-secret'],
    ] as const) {
      const [url, options] = fetcher.mock.calls[index]!
      expect(url).toBe(`/api/v1/organizations/org/applications/app/oidc-client${suffix}`)
      expect(options?.method).toBe(method)
      const headers = new Headers(options?.headers)
      expect(headers.get('If-Match')).toBe(etag)
      expect(headers.get('Idempotency-Key')).toBe(operation)
      expect(headers.get('X-Step-Up-Proof')).toBe('proof')
      expect(headers.get('X-CSRF-Token')).toBe('csrf')
    }
  })

  it('拒绝跨组织响应和读取接口中的额外密钥字段', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ client: { ...clientView, organization_id: 'other' } }))
      .mockResolvedValueOnce(reply({ client: clientView, client_secret: 'synthetic' }))
    const client = new KeyloClient(fetcher)
    await expect(client.getApplicationOidc('org', 'app')).rejects.toMatchObject({
      code: 'invalid_response',
    })
    await expect(client.getApplicationOidc('org', 'app')).rejects.toMatchObject({
      code: 'invalid_response',
    })
  })
})
