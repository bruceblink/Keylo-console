import { describe, expect, it } from 'vitest'

import { dereference, located, specification } from './openapi-pairing'

describe.skipIf(!specification)('字典删除权限和请求约定', () => {
  it.each([
    ['deletePlatformDictionary', 'platform'],
    ['deleteOrganizationDictionary', 'organization'],
  ] as const)('%s 使用独立删除权限和版本', (id, scope) => {
    const { method, operation } = located(id)
    expect(method).toBe('delete')
    expect(operation['x-access-scope']).toBe(scope)
    expect(operation['x-required-permission']).toBe(`${scope}.dictionaries.delete`)
    expect(operation.requestBody).toBeUndefined()
    const headers = operation.parameters
      ?.map(dereference)
      .filter((parameter) => parameter.in === 'header' && parameter.required)
      .map((parameter) => parameter.name)
    expect(headers).toEqual(expect.arrayContaining(['If-Match', 'Idempotency-Key']))
  })
})
