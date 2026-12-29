import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import type { PlatformCertificateProfileStatusUpdate } from './platform-certificate-profile-contracts'

const profile = {
  id: 'profile-draft',
  name: 'Example',
  trust_domain_id: 'domain-1',
  trust_domain: 'example.test',
  version: '9007199254740993',
  profile_type: 'server',
  status: 'draft',
  activation_available: true,
}
const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`

function authenticatedClient() {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      user: { id: 'actor', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'csrf',
    }),
  )
  return { fetcher, client: new KeyloClient(fetcher) }
}

describe('平台证书签发策略激活客户端', () => {
  it('保留版本字符串并提交唯一状态和操作头', async () => {
    const { client, fetcher } = authenticatedClient()
    const active = { ...profile, status: 'active', activation_available: false }
    fetcher
      .mockResolvedValueOnce(Response.json(profile, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json(active, { headers: { ETag: next } }))
    await client.session()
    await expect(client.getPlatformCertificateProfile(profile.id)).resolves.toEqual({
      data: profile,
      etag,
    })
    const operation = crypto.randomUUID()
    await expect(
      client.activatePlatformCertificateProfile(
        profile.id,
        { status: 'active' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: active, etag: next })
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/platform/certificate-profiles/profile-draft')
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/certificate-profiles/profile-draft/status')
    expect(request).toMatchObject({ method: 'PUT', body: '{"status":"active"}' })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })

  it('拒绝非法路径、状态和弱版本', async () => {
    const { client, fetcher } = authenticatedClient()
    const operation = crypto.randomUUID()
    const invalidStatus: unknown = { status: 'draft' }
    await client.session()
    await Promise.all(
      ['', 'a\0b', '界'.repeat(86)].map((id) =>
        expect(client.getPlatformCertificateProfile(id)).rejects.toMatchObject({
          code: 'invalid_path',
        }),
      ),
    )
    await expect(
      client.activatePlatformCertificateProfile(
        profile.id,
        invalidStatus as PlatformCertificateProfileStatusUpdate,
        etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.activatePlatformCertificateProfile(
        profile.id,
        { status: 'active' },
        'W/' + etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('拒绝不匹配的身份、版本和状态响应', async () => {
    const { client, fetcher } = authenticatedClient()
    fetcher
      .mockResolvedValueOnce(
        Response.json({ ...profile, id: 'other' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(profile, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(Response.json({ ...profile, version: 1 }, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...profile, status: 'active' }, { headers: { ETag: next } }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { ...profile, status: 'active', activation_available: false },
          { headers: { ETag: etag } },
        ),
      )
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformCertificateProfile(profile.id)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 2 }, () =>
        expect(
          client.activatePlatformCertificateProfile(
            profile.id,
            { status: 'active' },
            etag,
            crypto.randomUUID(),
          ),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })
})
