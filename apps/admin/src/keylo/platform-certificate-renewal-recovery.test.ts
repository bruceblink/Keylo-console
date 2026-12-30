import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const etag = `"${'a'.repeat(64)}"`
const result = { certificate_id: 'cert-1' }

function clientWithResponses(...responses: Response[]) {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      user: { id: 'actor', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'csrf',
    }),
  )
  for (const response of responses) {
    fetcher.mockResolvedValueOnce(response)
  }
  return { fetcher, client: new KeyloClient(fetcher) }
}

describe('平台证书续期恢复客户端', () => {
  it('读取强版本并使用同一目标提交空请求和验证凭据', async () => {
    const { client, fetcher } = clientWithResponses(
      Response.json(result, { headers: { ETag: etag } }),
      Response.json({ ...result, status: 'queued' }, { status: 202 }),
    )
    await client.session()
    await expect(client.getPlatformCertificateRenewalRecovery('cert-1')).resolves.toEqual({
      data: result,
      etag,
    })
    const operation = crypto.randomUUID()
    await expect(
      client.queuePlatformCertificateRenewalRecovery('cert-1', etag, operation, 'proof'),
    ).resolves.toEqual({ ...result, status: 'queued' })
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/certificates/cert-1/renewal-recovery')
    expect(request).toMatchObject({ method: 'POST', body: '{}' })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe(operation)
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })

  it('拒绝弱版本、错误目标、额外字段和错误状态', async () => {
    const { client } = clientWithResponses(
      Response.json(result, { headers: { ETag: 'W/' + etag } }),
      Response.json({ certificate_id: 'other' }, { headers: { ETag: etag } }),
      Response.json({ ...result, task_id: 'private' }, { headers: { ETag: etag } }),
      Response.json({ ...result, status: 'running' }, { status: 202 }),
      Response.json({ certificate_id: 'other', status: 'queued' }, { status: 202 }),
    )
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformCertificateRenewalRecovery('cert-1')).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 2 }, () =>
        expect(
          client.queuePlatformCertificateRenewalRecovery('cert-1', etag, crypto.randomUUID()),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })

  it('无效路径和版本不会发送请求', async () => {
    const { client, fetcher } = clientWithResponses()
    await client.session()
    await expect(client.getPlatformCertificateRenewalRecovery('../bad')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    await expect(
      client.queuePlatformCertificateRenewalRecovery('cert-1', 'W/' + etag, crypto.randomUUID()),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
