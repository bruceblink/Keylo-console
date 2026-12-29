import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import type { PlatformTrustDomainStatusUpdate } from './platform-trust-domain-contracts'

const domain = { id: 'domain-1', name: 'example.test', status: 'active' }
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

describe('平台信任域停用客户端', () => {
  it('读取强版本并只提交停用状态和原操作头', async () => {
    const { client, fetcher } = authenticatedClient()
    fetcher
      .mockResolvedValueOnce(Response.json(domain, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...domain, status: 'disabled' }, { headers: { ETag: next } }),
      )
    await client.session()
    await expect(client.getPlatformTrustDomain(domain.id)).resolves.toEqual({ data: domain, etag })
    const operation = crypto.randomUUID()
    await expect(
      client.disablePlatformTrustDomain(
        domain.id,
        { status: 'disabled' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: { ...domain, status: 'disabled' }, etag: next })
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/platform/trust-domains/domain-1')
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/trust-domains/domain-1/status')
    expect(request).toMatchObject({ method: 'PUT', body: '{"status":"disabled"}' })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })

  it('拒绝非法 ID、状态、额外字段和弱版本', async () => {
    const { client, fetcher } = authenticatedClient()
    const operation = crypto.randomUUID()
    const invalidStatus: unknown = { status: 'active' }
    await client.session()
    await Promise.all(
      ['', 'a\0b', '界'.repeat(86)].map((id) =>
        expect(client.getPlatformTrustDomain(id)).rejects.toMatchObject({ code: 'invalid_path' }),
      ),
    )
    await expect(
      client.disablePlatformTrustDomain(
        domain.id,
        invalidStatus as PlatformTrustDomainStatusUpdate,
        etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.disablePlatformTrustDomain(
        domain.id,
        { status: 'disabled', extra: true } as { status: 'disabled' },
        etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.disablePlatformTrustDomain(domain.id, { status: 'disabled' }, 'W/' + etag, operation),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('拒绝弱版本、错误身份、额外字段和不匹配的停用响应', async () => {
    const { client, fetcher } = authenticatedClient()
    fetcher
      .mockResolvedValueOnce(Response.json(domain, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(Response.json({ ...domain, id: 'other' }, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...domain, key: 'unexpected' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(domain, { headers: { ETag: next } }))
      .mockResolvedValueOnce(
        Response.json({ ...domain, status: 'disabled' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...domain, id: 'other', status: 'disabled' }, { headers: { ETag: next } }),
      )
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformTrustDomain(domain.id)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(
          client.disablePlatformTrustDomain(
            domain.id,
            { status: 'disabled' },
            etag,
            crypto.randomUUID(),
          ),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })
})
