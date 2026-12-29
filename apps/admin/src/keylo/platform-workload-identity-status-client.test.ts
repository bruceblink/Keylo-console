import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import type { PlatformWorkloadIdentityStatusUpdate } from './platform-workload-identity-contracts'

const binding = {
  id: 'workload-disable',
  principal_id: 'principal-1',
  principal_type: 'service',
  trust_domain: 'example.test',
  workload_path: '/service/api',
  status: 'active',
  not_before: '2026-01-01T00:00:00Z',
  not_after: '2027-01-01T00:00:00Z',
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

describe('平台工作负载绑定状态请求', () => {
  it('读取强版本并发送去空白的原因和原操作头', async () => {
    const { client, fetcher } = authenticatedClient()
    const updated = { ...binding, status: 'disabled' }
    fetcher
      .mockResolvedValueOnce(Response.json(binding, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json(updated, { headers: { ETag: next } }))
    await client.session()
    await expect(client.getPlatformWorkloadIdentity(binding.id)).resolves.toEqual({
      data: binding,
      etag,
    })
    const operation = crypto.randomUUID()
    await expect(
      client.replacePlatformWorkloadIdentityStatus(
        binding.id,
        { status: 'disabled', reason: '  合成原因  ' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: updated, etag: next })
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/platform/workload-identities/workload-disable')
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/workload-identities/workload-disable/status')
    expect(request).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ status: 'disabled', reason: '合成原因' }),
    })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })
})

describe('平台工作负载绑定状态校验', () => {
  it('撤销时省略原因并拒绝非法输入和弱版本', async () => {
    const { client, fetcher } = authenticatedClient()
    fetcher.mockResolvedValueOnce(
      Response.json({ ...binding, status: 'revoked' }, { headers: { ETag: next } }),
    )
    await client.session()
    const operation = crypto.randomUUID()
    await client.replacePlatformWorkloadIdentityStatus(
      binding.id,
      { status: 'revoked' },
      etag,
      operation,
    )
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({ body: '{"status":"revoked"}' })
    const invalid: unknown[] = [
      { status: 'active' },
      { status: 'disabled', extra: true },
      { status: 'revoked', reason: '' },
      { status: 'revoked', reason: '  ' },
      { status: 'revoked', reason: 'a\0b' },
      { status: 'revoked', reason: '界'.repeat(683) },
    ]
    await Promise.all(
      invalid.map((input) =>
        expect(
          client.replacePlatformWorkloadIdentityStatus(
            binding.id,
            input as PlatformWorkloadIdentityStatusUpdate,
            etag,
            operation,
          ),
        ).rejects.toMatchObject({ code: 'invalid_input' }),
      ),
    )
    await expect(
      client.replacePlatformWorkloadIdentityStatus(
        binding.id,
        { status: 'disabled' },
        'W/' + etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    await Promise.all(
      ['', 'a\0b', '界'.repeat(86)].map((id) =>
        expect(client.getPlatformWorkloadIdentity(id)).rejects.toMatchObject({
          code: 'invalid_path',
        }),
      ),
    )
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('拒绝弱版本、错误绑定、额外字段和不匹配的状态', async () => {
    const { client, fetcher } = authenticatedClient()
    fetcher
      .mockResolvedValueOnce(Response.json(binding, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...binding, id: 'other' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...binding, reason: 'unexpected' }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...binding, status: 'revoked' }, { headers: { ETag: next } }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...binding, status: 'disabled' }, { headers: { ETag: etag } }),
      )
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformWorkloadIdentity(binding.id)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 2 }, () =>
        expect(
          client.replacePlatformWorkloadIdentityStatus(
            binding.id,
            { status: 'disabled' },
            etag,
            crypto.randomUUID(),
          ),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })
})
