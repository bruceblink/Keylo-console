import { describe, expect, it } from 'vitest'

import { dereference, located, specification } from './openapi-pairing'

describe.skipIf(!specification)('本人邮箱接口配对', () => {
  it('核对本人会话、防伪要求、请求路径和状态', () => {
    const routes = [
      ['getAccountEmail', '/account/email', 'get', '200'],
      ['requestAccountEmail', '/account/email/requests', 'post', '202'],
      ['resendAccountEmail', '/account/email/requests/{id}/resend', 'post', '202'],
      ['cancelAccountEmail', '/account/email/requests/{id}', 'delete', '204'],
    ] as const
    for (const [id, path, method, success] of routes) {
      const route = located(id)
      expect(route.path).toBe(path)
      expect(route.method).toBe(method)
      expect(route.operation['x-access-scope']).toBe('session')
      expect(route.operation.security).toEqual(
        method === 'get' ? [{ sessionCookie: [] }] : [{ sessionCookie: [], csrfToken: [] }],
      )
      for (const status of [
        success,
        '401',
        '403',
        '429',
        '503',
        ...(method === 'get' ? [] : ['400', '409']),
      ]) {
        expect(route.operation.responses[status]).toBeDefined()
      }
    }
    for (const id of ['requestAccountEmail', 'resendAccountEmail', 'cancelAccountEmail']) {
      expect(located(id).operation.parameters?.map(dereference)).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'Origin', required: true })]),
      )
    }
  })
})
