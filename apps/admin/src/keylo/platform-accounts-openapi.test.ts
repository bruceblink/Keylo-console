import { describe, expect, it } from 'vitest'

import { dereference, example, located, scenario, spec, specification } from './openapi-pairing'

describe.skipIf(!specification)('平台账号配对规格', () => {
  it('限定权限、查询参数和账号字段', () => {
    const list = located('listPlatformAccounts')
    const detail = located('getPlatformAccount')
    expect(list).toMatchObject({ path: '/platform/accounts', method: 'get' })
    expect(detail).toMatchObject({ path: '/platform/accounts/{user_id}', method: 'get' })
    for (const { operation } of [list, detail]) {
      expect(operation).toMatchObject({
        'x-access-scope': 'platform',
        'x-required-permission': 'platform.accounts.read',
      })
    }
    const parameters = list.operation.parameters?.map(dereference)
    expect(parameters?.map((parameter) => parameter.name)).toEqual([
      'page',
      'page_size',
      'q',
      'status',
      'user_class',
    ])
    expect(parameters?.[2]?.schema).toMatchObject({
      minLength: 1,
      maxLength: 128,
      'x-no-control-characters': true,
      'x-trim-before-validation': true,
    })
    expect(spec().components.schemas.PlatformAccount).toMatchObject({
      additionalProperties: false,
      required: ['id', 'name', 'user_class', 'status'],
    })
    expect(spec().components.schemas.PlatformAccount!.properties!.user_class!.enum).toEqual([
      'internal_employee',
      'external_customer',
    ])
    expect(spec().components.schemas.PlatformAccount!.properties!.status!.enum).toEqual([
      'active',
      'disabled',
    ])
    expect(detail.operation.responses['404']).toBeDefined()
  })

  it('按规格发送组合筛选并读取详情和权限错误', async () => {
    const { client, verifyCalls } = scenario([
      {
        id: 'listPlatformAccounts',
        status: 200,
        query: {
          page: '2',
          page_size: '37',
          q: 'alice%_',
          status: 'active',
          user_class: 'internal_employee',
        },
      },
      { id: 'getPlatformAccount', status: 200, pathParams: { user_id: 'user-1' } },
      { id: 'getPlatformAccount', status: 403, pathParams: { user_id: 'user-1' } },
      {
        id: 'getPlatformAccount',
        status: 404,
        pathParams: { user_id: 'missing' },
        json: { code: 'not_found', message: '账号不存在。', request_id: 'req-1' },
      },
    ])
    await expect(
      client.listPlatformAccounts({
        page: 2,
        page_size: 37,
        q: ' alice%_ ',
        status: 'active',
        user_class: 'internal_employee',
      }),
    ).resolves.toEqual(example(located('listPlatformAccounts').operation.responses['200']!))
    await expect(client.getPlatformAccount('user-1')).resolves.toEqual(
      example(located('getPlatformAccount').operation.responses['200']!),
    )
    await expect(client.getPlatformAccount('user-1')).rejects.toMatchObject({ status: 403 })
    await expect(client.getPlatformAccount('missing')).rejects.toMatchObject({ status: 404 })
    verifyCalls()
  })
})
