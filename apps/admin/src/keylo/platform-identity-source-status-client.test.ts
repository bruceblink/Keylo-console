import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

const source = {
  id: 'source-1',
  name: 'upstream',
  display_name: 'Upstream',
  source_type: 'oidc_upstream',
  active: true,
}
const detail = {
  ...source,
  connection: {
    issuer: 'https://issuer.example',
    client_id: 'keylo',
    redirect_uri: 'https://keylo.example/v1/upstream/oidc/callback',
    credential_configured: true,
  },
}
const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`

describe('平台身份源状态客户端', () => {
  it('使用详情强版本、操作 ID 和二次验证凭据提交唯一状态字段', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          user: { id: 'actor', name: 'Admin' },
          organizations: [],
          permissions: [],
          platform_permissions: [
            'platform.identity_sources.read',
            'platform.identity_sources.write',
          ],
          csrf_token: 'csrf',
        }),
      )
      .mockResolvedValueOnce(Response.json(detail, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...source, active: false }, { headers: { ETag: next } }),
      )
    const client = new KeyloClient(fetcher)
    await client.session()
    await expect(client.getPlatformIdentitySource('source-1')).resolves.toEqual({
      data: detail,
      etag,
    })
    await expect(
      client.replacePlatformIdentitySourceStatus(
        'source-1',
        { active: false },
        etag,
        'operation-12345678',
        'proof',
      ),
    ).resolves.toEqual({ data: { ...source, active: false }, etag: next })
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/platform/identity-sources/source-1')
    const [path, request] = fetcher.mock.calls[2]!
    expect(path).toBe('/api/v1/platform/identity-sources/source-1/status')
    expect(request).toMatchObject({ method: 'PUT', body: '{"active":false}' })
    const headers = new Headers(request?.headers)
    expect(headers.get('If-Match')).toBe(etag)
    expect(headers.get('Idempotency-Key')).toBe('operation-12345678')
    expect(headers.get('X-Step-Up-Proof')).toBe('proof')
  })

  it('拒绝弱版本、错误身份、额外字段和未更新或不匹配的写入响应', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          user: { id: 'actor', name: 'Admin' },
          organizations: [],
          permissions: [],
          platform_permissions: [],
          csrf_token: 'csrf',
        }),
      )
      .mockResolvedValueOnce(Response.json(detail, { headers: { ETag: 'W/' + etag } }))
      .mockResolvedValueOnce(Response.json({ ...detail, id: 'other' }, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(Response.json({ ...source, config: {} }, { headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...source, active: false }, { headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(source, { headers: { ETag: next } }))
      .mockResolvedValueOnce(
        Response.json({ ...source, id: 'other', active: false }, { headers: { ETag: next } }),
      )
    const client = new KeyloClient(fetcher)
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.getPlatformIdentitySource('source-1')).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(
          client.replacePlatformIdentitySourceStatus(
            'source-1',
            { active: false },
            etag,
            'operation-12345678',
          ),
        ).rejects.toMatchObject({ code: 'invalid_response' }),
      ),
    )
  })

  it('拒绝非法路径、输入和版本且不发送请求', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = new KeyloClient(fetcher)
    await expect(client.getPlatformIdentitySource('bad\u0000id')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    await expect(
      client.replacePlatformIdentitySourceStatus(
        'source-1',
        { active: false, extra: true } as { active: boolean },
        etag,
        'operation-12345678',
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.replacePlatformIdentitySourceStatus(
        'source-1',
        { active: false },
        'W/' + etag,
        'operation-12345678',
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
