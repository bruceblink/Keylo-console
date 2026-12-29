import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const certificate = {
  id: 'cert-1',
  serial_number: 'serial-1',
  subject: 'CN=example',
  trust_domain: 'example.test',
  status: 'issued',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
}
const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`

function authenticatedFetcher() {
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

describe('平台证书撤销客户端', () => {
  it('读取强版本并发送去空格的原因、操作 ID 和验证凭据', async () => {
    const { client, fetcher } = authenticatedFetcher()
    fetcher
      .mockResolvedValueOnce(Response.json(certificate, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...certificate, status: 'revoked' }, { headers: { ETag: next } }),
      )
    await client.session()
    await expect(client.getPlatformCertificate('cert-1')).resolves.toEqual({
      data: certificate,
      etag,
    })
    const operation = crypto.randomUUID()
    await expect(
      client.revokePlatformCertificate(
        'cert-1',
        { reason: '  合成验收撤销原因  ' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: { ...certificate, status: 'revoked' }, etag: next })
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/platform/certificates/cert-1')
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/certificates/cert-1/revocation')
    expect(request).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ reason: '合成验收撤销原因' }),
    })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })

  it('按 UTF-8 字节限制原因，拒绝额外字段和非法版本而不发送请求', async () => {
    const { client, fetcher } = authenticatedFetcher()
    const operation = crypto.randomUUID()
    await client.session()
    await Promise.all(
      ['', '  ', '界'.repeat(683)].map((reason) =>
        expect(
          client.revokePlatformCertificate('cert-1', { reason }, etag, operation),
        ).rejects.toMatchObject({ code: 'invalid_input' }),
      ),
    )
    await expect(
      client.revokePlatformCertificate(
        'cert-1',
        { reason: 'x', extra: true } as { reason: string },
        etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.revokePlatformCertificate('cert-1', { reason: 'x' }, 'W/' + etag, operation),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('拒绝弱版本、错误身份、额外字段和不符合撤销结果的响应', async () => {
    const { client, fetcher } = authenticatedFetcher()
    fetcher
      .mockResolvedValueOnce(Response.json(certificate, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...certificate, id: 'other' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...certificate, chain_pem: 'unexpected' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(certificate, { headers: { ETag: next } }))
      .mockResolvedValueOnce(
        Response.json({ ...certificate, status: 'revoked' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { ...certificate, id: 'other', status: 'revoked' },
          { headers: { ETag: next } },
        ),
      )
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformCertificate('cert-1')).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(
          client.revokePlatformCertificate('cert-1', { reason: 'x' }, etag, crypto.randomUUID()),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })
})
