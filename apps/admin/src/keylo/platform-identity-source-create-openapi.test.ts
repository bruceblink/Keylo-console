import { describe, expect, it } from 'vitest'

import {
  dereference,
  example,
  located,
  request,
  scenario,
  spec,
  specification,
} from './openapi-pairing'
import { platformIdentitySourceDetailSchema } from './platform-identity-source-contracts'

describe.skipIf(!specification)('平台身份源创建和维护配对规格', () => {
  it.each([
    {
      id: 'createPlatformIdentitySource',
      method: 'post',
      path: '/platform/identity-sources',
      status: '201',
      schema: 'PlatformIdentitySourceCreate',
      fields: ['name', 'display_name', 'issuer', 'client_id', 'client_secret', 'redirect_uri'],
    },
    {
      id: 'replacePlatformIdentitySource',
      method: 'put',
      path: '/platform/identity-sources/{source_id}',
      status: '200',
      schema: 'PlatformIdentitySourceEdit',
      fields: ['display_name', 'client_secret'],
    },
  ])(
    '$id 的权限、版本、敏感字段和响应符合配对规格',
    ({ id, method, path, status, schema, fields }) => {
      const operation = located(id)
      expect(operation).toMatchObject({ path, method })
      expect(operation.operation).toMatchObject({
        'x-access-scope': 'platform',
        'x-required-permission': 'platform.identity_sources.write',
        'x-additional-required-permissions': ['platform.identity_sources.read'],
      })
      expect(operation.operation.parameters?.map(dereference).map((p) => p.name)).toEqual(
        method === 'post'
          ? ['Origin', 'Idempotency-Key', 'X-Step-Up-Proof']
          : ['Origin', 'If-Match', 'Idempotency-Key', 'X-Step-Up-Proof'],
      )
      const request = spec().components.schemas[schema]!
      expect(request).toMatchObject({ type: 'object', additionalProperties: false })
      expect(Object.keys(request.properties ?? {})).toEqual(fields)
      expect(request.properties?.client_secret).toMatchObject({ type: 'string', writeOnly: true })
      const response = dereference(operation.operation.responses[status]!)
      expect(response.headers?.ETag).toMatchObject({
        required: true,
        schema: { pattern: '^"[0-9a-f]{64}"$' },
      })
      const result = platformIdentitySourceDetailSchema.parse(example(response))
      expect(result.connection?.credential_configured).toBe(true)
      expect(result).not.toHaveProperty('client_secret')
      for (const code of ['400', '401', '403', '409', '428', '429', '503']) {
        expect(operation.operation.responses[code]).toBeDefined()
      }
      expect(spec()['x-implemented-operations']).toContain(id)
    },
  )
})

describe.skipIf(!specification)('平台身份源配对客户端', () => {
  it('通过配对响应读取公开连接信息', async () => {
    const id = 'getPlatformIdentitySource'
    const source = platformIdentitySourceDetailSchema.parse(
      example(located(id).operation.responses['200']!),
    )
    const etag = `"${'a'.repeat(64)}"`
    const { client, verifyCalls } = scenario([
      { id: 'getSession', status: 200 },
      { id, status: 200, pathParams: { source_id: source.id }, responseHeaders: { ETag: etag } },
    ])
    await client.session()
    await expect(client.getPlatformIdentitySource(source.id)).resolves.toEqual({
      data: source,
      etag,
    })
    verifyCalls()
  })

  it.each(['createPlatformIdentitySource', 'replacePlatformIdentitySource'] as const)(
    '%s 通过统一客户端发送配对请求',
    async (id) => {
      const create = id === 'createPlatformIdentitySource'
      const body = request<Record<string, string>>(id)
      const etag = `"${'a'.repeat(64)}"`
      const next = `"${'b'.repeat(64)}"`
      const key = crypto.randomUUID()
      const result = platformIdentitySourceDetailSchema.parse(
        example(located(id).operation.responses[create ? '201' : '200']!),
      )
      const { client, verifyCalls } = scenario([
        { id: 'getSession', status: 200 },
        {
          id,
          status: create ? 201 : 200,
          ...(create ? {} : { pathParams: { source_id: result.id } }),
          headers: {
            'Idempotency-Key': key,
            'X-Step-Up-Proof': 'proof',
            ...(create ? {} : { 'If-Match': etag }),
          },
          responseHeaders: { ETag: next },
        },
      ])
      await client.session()
      const response = create
        ? await client.createPlatformIdentitySource(
            {
              name: body.name!,
              display_name: body.display_name!,
              issuer: body.issuer!,
              client_id: body.client_id!,
              client_secret: body.client_secret!,
              redirect_uri: body.redirect_uri!,
            },
            key,
            'proof',
          )
        : await client.replacePlatformIdentitySource(
            result.id,
            { display_name: body.display_name!, client_secret: body.client_secret! },
            etag,
            key,
            'proof',
          )
      expect(response).toEqual({ data: result, etag: next })
      verifyCalls()
    },
  )
})
