import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import {
  createPlatformIdentitySourceSchema,
  platformIdentitySourceCallback,
  updatePlatformIdentitySourceSchema,
} from './platform-identity-source-contracts'

const input = {
  name: 'staff-login',
  display_name: '员工登录',
  issuer: 'https://issuer.example',
  client_id: 'keylo',
  client_secret: 'test-secret',
  redirect_uri: 'https://keylo.example/v1/upstream/oidc/callback',
}
const source = {
  id: 'source-1',
  name: input.name,
  display_name: input.display_name,
  source_type: 'oidc_upstream',
  active: false,
  connection: {
    issuer: input.issuer,
    client_id: input.client_id,
    redirect_uri: input.redirect_uri,
    credential_configured: true,
  },
}
const etag = `"${'a'.repeat(64)}"`
const next = `"${'b'.repeat(64)}"`
const operation = 'operation-12345678'

function authenticated() {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    Response.json({
      user: { id: 'admin', name: 'Admin' },
      organizations: [],
      permissions: [],
      platform_permissions: [],
      csrf_token: 'csrf',
    }),
  )
  return { fetcher, client: new KeyloClient(fetcher) }
}

describe('平台身份源输入', () => {
  it('从安装公共地址生成精确回调，无法确认时允许手工填写', () => {
    expect(platformIdentitySourceCallback('https://keylo.example/')).toBe(input.redirect_uri)
    expect(platformIdentitySourceCallback('http://localhost:8000')).toBe(
      'http://localhost:8000/v1/upstream/oidc/callback',
    )
    for (const value of [
      null,
      '',
      'not a URL',
      'https://keylo.example/path',
      'https://user@keylo.example',
      'http://remote.example',
    ]) {
      expect(platformIdentitySourceCallback(value)).toBeUndefined()
    }
  })
  it('验证字节长度、地址和密钥，保留密钥原值', () => {
    expect(
      createPlatformIdentitySourceSchema.parse({
        ...input,
        name: ' Staff-Login ',
        client_secret: ' secret ',
      }),
    ).toMatchObject({ name: 'staff-login', client_secret: ' secret ' })
    for (const change of [
      { name: '-bad' },
      { name: 'Keylo' },
      { name: 'a'.repeat(129) },
      { display_name: '界'.repeat(67) },
      { issuer: 'http://issuer.example' },
      { issuer: 'https://user@issuer.example' },
      { issuer: 'https://issuer.example?q=1' },
      { client_id: ' keylo' },
      { client_secret: ' ' },
      { client_secret: '[REDACTED]' },
      { client_secret: 'x\ny' },
      { redirect_uri: 'https://keylo.example/wrong' },
      { redirect_uri: 'http://remote.example/v1/upstream/oidc/callback' },
    ]) {
      expect(createPlatformIdentitySourceSchema.safeParse({ ...input, ...change }).success).toBe(
        false,
      )
    }
    expect(
      createPlatformIdentitySourceSchema.safeParse({
        ...input,
        redirect_uri: 'http://localhost:8000/v1/upstream/oidc/callback',
      }).success,
    ).toBe(true)
    expect(
      updatePlatformIdentitySourceSchema.safeParse({ display_name: '新名称', client_secret: '' })
        .success,
    ).toBe(false)
    expect(
      updatePlatformIdentitySourceSchema.safeParse({ display_name: '新名称', issuer: input.issuer })
        .success,
    ).toBe(false)
  })
})

describe('平台身份源写入客户端', () => {
  it('创建不带版本，更新带版本，密钥仅在请求体发送', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(Response.json(source, { status: 201, headers: { ETag: etag } }))
      .mockResolvedValueOnce(
        Response.json({ ...source, display_name: '新名称' }, { headers: { ETag: next } }),
      )
    await client.session()
    await expect(client.createPlatformIdentitySource(input, operation, 'proof')).resolves.toEqual({
      data: source,
      etag,
    })
    await expect(
      client.replacePlatformIdentitySource(
        'source-1',
        { display_name: '新名称' },
        etag,
        operation,
        'proof',
      ),
    ).resolves.toEqual({ data: { ...source, display_name: '新名称' }, etag: next })
    const [createPath, create] = fetcher.mock.calls[1]!
    expect(createPath).toBe('/api/v1/platform/identity-sources')
    expect(create?.method).toBe('POST')
    expect(JSON.parse(create?.body as string)).toEqual(input)
    expect(new Headers(create?.headers).get('If-Match')).toBeNull()
    expect(new Headers(create?.headers).get('X-Step-Up-Proof')).toBe('proof')
    const [updatePath, update] = fetcher.mock.calls[2]!
    expect(updatePath).toBe('/api/v1/platform/identity-sources/source-1')
    expect(update?.method).toBe('PUT')
    expect(JSON.parse(update?.body as string)).toEqual({ display_name: '新名称' })
    expect(new Headers(update?.headers).get('If-Match')).toBe(etag)
    expect(new Headers(update?.headers).get('Idempotency-Key')).toBe(operation)
  })

  it('拒绝含密钥的响应、错误状态和弱版本，非法输入不发送', async () => {
    const { client, fetcher } = authenticated()
    fetcher
      .mockResolvedValueOnce(
        Response.json(
          { ...source, client_secret: input.client_secret },
          { status: 201, headers: { ETag: etag } },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({ ...source, active: true }, { status: 201, headers: { ETag: etag } }),
      )
      .mockResolvedValueOnce(Response.json(source, { status: 201, headers: { ETag: 'W/' + etag } }))
    await client.session()
    await Promise.all(
      Array.from({ length: 3 }, () =>
        expect(client.createPlatformIdentitySource(input, operation)).rejects.toMatchObject({
          code: 'invalid_response',
        }),
      ),
    )
    await expect(
      client.createPlatformIdentitySource({ ...input, client_secret: '' }, operation),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      client.replacePlatformIdentitySource(
        'source-1',
        { display_name: '新名称' },
        'W/' + etag,
        operation,
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
})
