import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'
import { dereference, example, located, scenario, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台身份源目录配对规格', () => {
  it('仅提供受专用权限约束的列表操作和公开字段', () => {
    const { path, method, operation } = located('listPlatformIdentitySources')
    expect(path).toBe('/platform/identity-sources')
    expect(method).toBe('get')
    const detail = located('getPlatformIdentitySource')
    const write = located('replacePlatformIdentitySourceStatus')
    expect(
      Object.keys(spec().paths)
        .filter((key) => key.startsWith(path))
        .sort(),
    ).toEqual([path, path + '/{source_id}', path + '/{source_id}/status'])
    expect(detail).toMatchObject({ path: path + '/{source_id}', method: 'get' })
    expect(write).toMatchObject({ path: path + '/{source_id}/status', method: 'put' })
    expect(
      Object.keys(spec().paths[detail.path]!)
        .filter((key) => key !== 'parameters')
        .sort(),
    ).toEqual(['get', 'put'])
    expect(Object.keys(spec().paths[write.path]!).filter((key) => key !== 'parameters')).toEqual([
      'put',
    ])
    expect(Object.keys(spec().paths[path]!).sort()).toEqual(['get', 'post'])
    expect(operation).toMatchObject({
      'x-access-scope': 'platform',
      'x-required-permission': 'platform.identity_sources.read',
    })
    const parameters = operation.parameters?.map(dereference)
    expect(parameters?.map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'q',
      'status',
    ])
    expect(parameters?.[2]?.schema).toMatchObject({
      minLength: 1,
      maxLength: 128,
      'x-no-control-characters': true,
      'x-trim-before-validation': true,
    })
    expect(parameters?.[3]?.schema?.enum).toEqual(['active', 'disabled'])
    const source = spec().components.schemas.PlatformIdentitySource!
    expect(source).toMatchObject({
      additionalProperties: false,
      required: ['id', 'name', 'display_name', 'source_type', 'active'],
    })
    expect(Object.keys(source.properties!).sort()).toEqual([
      'active',
      'display_name',
      'id',
      'name',
      'source_type',
    ])
    expect(source.properties?.source_type.enum).toEqual([
      'local_password',
      'oauth2',
      'oidc_upstream',
      'ldap',
    ])
  })

  it('发送字面搜索和状态并处理权限错误', async () => {
    const op = 'listPlatformIdentitySources'
    const params = { page: 2, page_size: 10, q: '  staff%_  ', status: 'disabled' } as const
    const query = { page: '2', page_size: '10', q: 'staff%_', status: 'disabled' }
    const { client, verifyCalls } = scenario([
      { id: op, status: 200, query },
      { id: op, status: 403, query },
    ])
    await expect(client.listPlatformIdentitySources(params)).resolves.toEqual(
      example(located(op).operation.responses['200']!),
    )
    await expect(client.listPlatformIdentitySources(params)).rejects.toMatchObject({ status: 403 })
    verifyCalls()
  })
})

it('平台身份源客户端拒绝控制字符和响应中的配置字段', async () => {
  const fetcher = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json({
        items: [
          {
            id: 'source-1',
            name: '',
            display_name: '',
            source_type: 'oauth2',
            active: false,
            config: {},
          },
        ],
        pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
      }),
    ),
  )
  const client = new KeyloClient(fetcher)
  const params = { page: 1, page_size: 20 }
  await expect(
    client.listPlatformIdentitySources({ ...params, q: 'test\nquery' }),
  ).rejects.toMatchObject({ code: 'invalid_input' })
  expect(fetcher).not.toHaveBeenCalled()
  await expect(client.listPlatformIdentitySources(params)).rejects.toMatchObject({
    code: 'invalid_response',
  })
})
